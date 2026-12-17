import { randomUUID } from "node:crypto";
import { Router } from "express";
import { prisma } from "../../config/db";
import type { Prisma } from "../../generated/prisma/client";
import { assertOwner, ownerWhere, requireAnyPermission, requirePermission } from "../../middleware/auth";
import { generateCode } from "../../utils/codeGenerator";
import { HttpError } from "../../utils/httpError";
import { idFilter, parseIdList } from "../../utils/idList";
import { deleteImages, isStorageConfigured, putImage, signedImageUrl } from "../../utils/objectStorage";
import { parseDateRange, parsePagination } from "../../utils/pagination";
import { expenseProposalNotifications } from "../notifications/notifications.service";
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_PROPOSAL,
  expenseProposalAdvanceSchema,
  expenseProposalCompleteSchema,
  expenseProposalImageUploadSchema,
  expenseProposalRejectSchema,
  expenseProposalSchema,
} from "./expenseProposals.schemas";
import {
  assertParties,
  completeProposal,
  decideProposal,
  expenseProposalDetailInclude,
  expenseProposalExportInclude,
  expenseProposalListInclude,
  findOwnedProposal,
  NOT_FOUND_MESSAGE,
  recordAdvance,
  toProposalData,
} from "./expenseProposals.service";

export const expenseProposalsRouter = Router();

const STATUSES = ["PENDING", "APPROVED", "REJECTED", "ADVANCED", "SPENT"] as const;

expenseProposalsRouter.get("/", requirePermission("EXPENSE_PROPOSALS"), async (req, res) => {
  const { from, to } = parseDateRange(req);
  const { status, createdById, shopId } = req.query as Record<string, string>;
  const { skip, take, page, pageSize } = parsePagination(req, 20);

  const where: Prisma.ExpenseProposalWhereInput = {
    proposalDate: from || to ? { gte: from, lte: to } : undefined,
    // Giá trị lạ thì bỏ qua bộ lọc — query string gõ tay được.
    status: STATUSES.find((s) => s === status),
    // Phạm vi SELF chỉ thấy phiếu của mình; ALL thấy hết, lọc theo quán qua ?createdById=.
    createdById: ownerWhere(req.user, createdById),
    // Lọc theo quán chi (chọn được nhiều, `?shopId=a,b`). Chỉ THU HẸP thêm: phạm vi SELF vẫn bị ép theo người lập ở dòng trên.
    shopId: idFilter(parseIdList(shopId)),
  };

  const [items, total, spentSum, plannedSum] = await Promise.all([
    prisma.expenseProposal.findMany({
      where,
      orderBy: [{ proposalDate: "desc" }, { createdAt: "desc" }],
      skip,
      take,
      // Nút Xuất Excel lấy từng trang 500 kèm bảng chi thực tế; bảng thường giữ include nhẹ.
      include: req.query.withSpentItems ? expenseProposalExportInclude : expenseProposalListInclude,
    }),
    prisma.expenseProposal.count({ where }),
    // Dải tổng chân bảng = cộng cột "Tổng tiền" của CẢ bộ lọc, không phải của trang đang xem. Cột đó hiện
    // THỰC CHI khi phiếu đã hoàn thành (`spentAmount` chỉ được ghi ở bước Hoàn thành), còn lại là số dự
    // kiến — nên cộng hai nửa riêng, khớp đúng `expenseProposalDisplayTotal` của web/app.
    prisma.expenseProposal.aggregate({ where: { AND: [where, { spentAmount: { not: null } }] }, _sum: { spentAmount: true } }),
    prisma.expenseProposal.aggregate({ where: { AND: [where, { spentAmount: null }] }, _sum: { totalAmount: true } }),
  ]);
  const sumTotalAmount = Number(spentSum._sum.spentAmount ?? 0) + Number(plannedSum._sum.totalAmount ?? 0);
  // Đặt tên `sumTotalAmount`, không phải `totalAmount`: mỗi phiếu trong `items` đã có trường đó.
  res.json({ items, total, sumTotalAmount, page, pageSize });
});

expenseProposalsRouter.get("/:id", requirePermission("EXPENSE_PROPOSALS"), async (req, res) => {
  const item = await prisma.expenseProposal.findUnique({ where: { id: req.params.id }, include: expenseProposalDetailInclude });
  if (!item) throw new HttpError(404, NOT_FOUND_MESSAGE);
  assertOwner(item, req.user, NOT_FOUND_MESSAGE);
  res.json(item);
});

expenseProposalsRouter.post("/", requirePermission("EXPENSE_PROPOSALS"), async (req, res) => {
  const data = expenseProposalSchema.parse(req.body);
  await assertParties(data, req.user?.id);
  const { header, items } = toProposalData(data);
  const item = await prisma.expenseProposal.create({
    data: {
      ...header,
      code: generateCode("DX"),
      createdById: req.user?.id,
      items: { create: items },
    },
    include: expenseProposalDetailInclude,
  });
  // Gửi sau khi đã ghi xong, không await — lỗi thông báo không được làm hỏng việc lập phiếu.
  if (req.user) expenseProposalNotifications.created(item, req.user);
  res.status(201).json(item);
});

// Chỉ sửa được khi còn Chờ duyệt: đã duyệt mà vẫn sửa được số tiền thì quyết định duyệt mất nghĩa.
// createdById giữ nguyên — sửa hộ thì phiếu vẫn thuộc về quán đã lập.
expenseProposalsRouter.put("/:id", requirePermission("EXPENSE_PROPOSALS"), async (req, res) => {
  const id = req.params.id as string;
  const data = expenseProposalSchema.parse(req.body);

  const existing = await findOwnedProposal(id, req.user);
  if (existing.status !== "PENDING") throw new HttpError(409, "Chỉ sửa được phiếu đang chờ duyệt");

  // Luật quán chi tính theo NGƯỜI LẬP phiếu, không phải người đang sửa: admin sửa hộ phiếu của quán
  // thì quán chi vẫn phải là quán đó.
  await assertParties(data, existing.createdById);
  const { header, items } = toProposalData(data);

  const item = await prisma.$transaction(
    async (tx) => {
      // Điều kiện status nằm trong câu UPDATE: admin duyệt đúng lúc đang lưu thì không ghi đè.
      const { count } = await tx.expenseProposal.updateMany({ where: { id, status: "PENDING" }, data: header });
      if (count === 0) throw new HttpError(409, "Phiếu vừa được duyệt hoặc từ chối, không sửa được nữa");
      await tx.expenseProposalItem.deleteMany({ where: { expenseProposalId: id } });
      await tx.expenseProposalItem.createMany({ data: items.map((it) => ({ ...it, expenseProposalId: id })) });
      return tx.expenseProposal.findUniqueOrThrow({ where: { id }, include: expenseProposalDetailInclude });
    },
    { timeout: 20000 },
  );
  res.json(item);
});

expenseProposalsRouter.delete("/:id", requirePermission("EXPENSE_PROPOSALS"), async (req, res) => {
  const id = req.params.id as string;
  const existing = await findOwnedProposal(id, req.user);
  // Phiếu đã có quyết định duyệt / đã chi tiền là hồ sơ tài chính: chỉ vai trò hệ thống xoá được. Quyền
  // DELETE không đủ, vì vai trò quán cũng giữ nó để xoá phiếu Chờ duyệt của mình.
  const anyStatus = req.user?.isSystem === true;
  if (!anyStatus && existing.status !== "PENDING") {
    throw new HttpError(409, "Chỉ xoá được phiếu đang chờ duyệt — phiếu đã xử lý chỉ Quản trị viên mới xoá được");
  }

  // Đọc khoá ảnh TRƯỚC khi xoá: cascade dọn sạch dòng trong DB (hạng mục, tạm ứng, thực chi, ảnh) nhưng
  // không đụng tới file trên R2.
  const images = await prisma.expenseProposalImage.findMany({ where: { expenseProposalId: id }, select: { objectKey: true } });

  const { count } = await prisma.expenseProposal.deleteMany({ where: { id, status: anyStatus ? undefined : "PENDING" } });
  if (count === 0) {
    // Vai trò hệ thống không kèm điều kiện trạng thái, nên 0 dòng nghĩa là người khác vừa xoá mất.
    if (anyStatus) throw new HttpError(404, NOT_FOUND_MESSAGE);
    throw new HttpError(409, "Phiếu vừa được duyệt hoặc từ chối, không xoá được nữa");
  }
  await deleteImages(images.map((image) => image.objectKey));
  res.status(204).end();
});

// --- Duyệt lần đầu: quyền Duyệt VÀ phải là người duyệt của phiếu (hoặc vai trò hệ thống) ---

expenseProposalsRouter.post("/:id/approve", requirePermission("EXPENSE_PROPOSALS", "APPROVE"), async (req, res) => {
  const item = await decideProposal(req.params.id as string, req.user, "APPROVED");
  // Gửi sau khi đã ghi xong, không await — lỗi thông báo không được làm hỏng thao tác chính.
  if (req.user) expenseProposalNotifications.decided(item, req.user, "APPROVED");
  res.json(item);
});

expenseProposalsRouter.post("/:id/reject", requirePermission("EXPENSE_PROPOSALS", "APPROVE"), async (req, res) => {
  const { reason } = expenseProposalRejectSchema.parse(req.body);
  const item = await decideProposal(req.params.id as string, req.user, "REJECTED", reason);
  if (req.user) expenseProposalNotifications.decided(item, req.user, "REJECTED");
  res.json(item);
});

// --- Tạm ứng: lần đầu (Đã duyệt → Đã tạm ứng) và tạm ứng thêm (giữ Đã tạm ứng) ---

expenseProposalsRouter.post("/:id/advance", requirePermission("EXPENSE_PROPOSALS", "ADVANCE"), async (req, res) => {
  const { amount, note } = expenseProposalAdvanceSchema.parse(req.body);
  const { item, amount: recorded } = await recordAdvance(req.params.id as string, req.user, amount, note);
  if (req.user) expenseProposalNotifications.advanced(item, req.user, recorded);
  res.json(item);
});

// --- Hoàn thành: hạng mục thực chi (được vượt tổng dự kiến) + ngày nộp hoá đơn; ảnh chứng từ đính riêng ngay sau đó (Tạm ứng cũng vậy) ---

expenseProposalsRouter.post("/:id/complete", requirePermission("EXPENSE_PROPOSALS", "COMPLETE"), async (req, res) => {
  const { items, invoiceDate } = expenseProposalCompleteSchema.parse(req.body);
  const item = await completeProposal(req.params.id as string, req.user, items, invoiceDate);
  if (req.user) expenseProposalNotifications.completed(item, req.user);
  res.json(item);
});

// --- Ảnh chứng từ: cùng khuôn Chi chốt ca (file trên R2, URL ký có hạn) ---

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Chỗ DUY NHẤT ký URL xem ảnh — gọi khi người dùng mở phần chứng từ, không phải mỗi lần tải phiếu.
expenseProposalsRouter.get("/:id/images", requirePermission("EXPENSE_PROPOSALS"), async (req, res) => {
  const id = req.params.id as string;
  await findOwnedProposal(id, req.user);

  const images = await prisma.expenseProposalImage.findMany({
    where: { expenseProposalId: id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const withUrls = await Promise.all(
    images.map(async (image) => ({
      id: image.id,
      contentType: image.contentType,
      size: image.size,
      url: await signedImageUrl(image.objectKey),
    })),
  );
  res.json(withUrls);
});

// Người tạm ứng hoặc người hoàn thành đều đính/xoá được chứng từ (biên lai chuyển khoản lúc ứng, hoá đơn
// lúc quyết toán) — chung một mục, không gắn theo lần ứng.
const canManageImages = requireAnyPermission("EXPENSE_PROPOSALS.COMPLETE", "EXPENSE_PROPOSALS.ADVANCE");

// Chỉ khi đã có tiền ra: Đã tạm ứng hoặc Đã hoàn thành. Phiếu kế toán chi (không tạm ứng) vẫn chỉ
// đính được sau Hoàn thành.
expenseProposalsRouter.post("/:id/images", canManageImages, async (req, res) => {
  if (!isStorageConfigured()) {
    throw new HttpError(503, "Chưa cấu hình kho ảnh (Cloudflare R2) nên không đính được ảnh");
  }
  const id = req.params.id as string;
  const proposal = await findOwnedProposal(id, req.user);
  if (proposal.status !== "ADVANCED" && proposal.status !== "SPENT") {
    throw new HttpError(409, "Chỉ đính chứng từ cho phiếu đã tạm ứng hoặc đã hoàn thành");
  }
  const { images } = expenseProposalImageUploadSchema.parse(req.body);

  const existingCount = await prisma.expenseProposalImage.count({ where: { expenseProposalId: id } });
  if (existingCount + images.length > MAX_IMAGES_PER_PROPOSAL) {
    throw new HttpError(
      400,
      `Mỗi phiếu tối đa ${MAX_IMAGES_PER_PROPOSAL} ảnh chứng từ (đang có ${existingCount}, chọn thêm ${images.length})`,
    );
  }

  // Giải base64 và kiểm kích thước THẬT (chuỗi base64 dài hơn dữ liệu gốc ~33%). Kiểm hết trước khi
  // đẩy ảnh đầu tiên lên, để file lỗi không kịp sinh rác trên R2.
  const decoded = images.map((image, index) => {
    const buffer = Buffer.from(image.dataBase64, "base64");
    if (buffer.length === 0) throw new HttpError(400, `Ảnh ${index + 1} không đọc được`);
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new HttpError(400, `Ảnh ${index + 1} nặng quá ${Math.round(MAX_IMAGE_BYTES / 1000)} KB`);
    }
    return { buffer, contentType: image.contentType };
  });

  const uploaded: string[] = [];
  try {
    for (const image of decoded) {
      const key = `expense-proposals/${id}/${randomUUID()}.${EXTENSION_BY_TYPE[image.contentType]}`;
      await putImage(key, image.buffer, image.contentType);
      uploaded.push(key);
    }
  } catch (error) {
    // Lỗi giữa chừng: dọn những file vừa đẩy lên rồi mới ném, không để lại file mồ côi.
    await deleteImages(uploaded);
    throw error;
  }

  await prisma.expenseProposalImage.createMany({
    data: uploaded.map((objectKey, index) => ({
      expenseProposalId: id,
      objectKey,
      contentType: decoded[index]!.contentType,
      size: decoded[index]!.buffer.length,
      sortOrder: existingCount + index,
    })),
  });
  res.status(201).json({ created: uploaded.length });
});

expenseProposalsRouter.delete("/:id/images/:imageId", canManageImages, async (req, res) => {
  const id = req.params.id as string;
  await findOwnedProposal(id, req.user);

  const image = await prisma.expenseProposalImage.findUnique({ where: { id: req.params.imageId as string } });
  // Kiểm cả expenseProposalId: id ảnh của phiếu khác thì coi như không tồn tại.
  if (!image || image.expenseProposalId !== id) throw new HttpError(404, "Không tìm thấy ảnh");

  await prisma.expenseProposalImage.delete({ where: { id: image.id } });
  await deleteImages([image.objectKey]);
  res.status(204).end();
});
