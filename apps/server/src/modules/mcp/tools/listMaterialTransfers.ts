import { prisma } from "../../../config/db";
import { capRows, dateRangeInput, dateTimeRange, defineTool, formatVnDateTime, num, shopIdParam } from "../shared";

export const listMaterialTransfers = defineTool({
  name: "list_material_transfers",
  title: "Điều chuyển nguyên liệu",
  description:
    "Phiếu điều chuyển nguyên liệu giữa hai quán, theo ngày điều chuyển (giờ VN). shopId lọc phiếu mà quán đó là bên gửi HOẶC bên nhận. " +
    "Mỗi dòng: wholeQuantity theo đơn vị chính (unit), looseQuantity là SL lẻ theo đơn vị công thức (looseUnit, vd gam) đã trừ vỏ; " +
    "costPrice là giá vốn theo đơn vị chính, có thể trống. " +
    "finishedItems = đồ thành phẩm pha sẵn được điều chuyển (quantity theo đơn vị của món); Check Cost quy chúng về " +
    "nguyên liệu bằng công thức của từng quán. " +
    "status: PENDING = quán gửi đã lập, quán nhận CHƯA xác nhận; COMPLETED = quán nhận đã xác nhận (receivedAt). " +
    "received* là SL quán nhận xác nhận (null khi chưa nhận). Check Cost CHỈ tính phiếu COMPLETED, theo SL NHẬN ở cả hai quán " +
    "(chênh giữa SL gửi và SL nhận là hao hụt của quán gửi).",
  input: { ...dateRangeInput, shopId: shopIdParam },
  run: async ({ from, to, shopId }) => {
    const transfers = await prisma.materialTransfer.findMany({
      where: {
        transferAt: dateTimeRange(from, to),
        ...(shopId ? { OR: [{ fromUserId: shopId }, { toUserId: shopId }] } : {}),
      },
      orderBy: { transferAt: "asc" },
      include: {
        fromUser: { select: { name: true } },
        toUser: { select: { name: true } },
        items: {
          include: {
            product: { select: { code: true, name: true, unit: { select: { name: true } }, recipeUnit: { select: { name: true } } } },
            supplier: { select: { name: true } },
          },
        },
        finishedItems: {
          include: { finishedGoodItem: { select: { code: true, name: true, unit: { select: { name: true } } } } },
        },
      },
    });
    return capRows(
      transfers.map((t) => ({
        code: t.code,
        transferAt: formatVnDateTime(t.transferAt),
        fromShop: t.fromUser.name,
        toShop: t.toUser.name,
        status: t.status,
        receivedAt: t.receivedAt ? formatVnDateTime(t.receivedAt) : null,
        note: t.note,
        items: t.items.map((it) => ({
          productCode: it.product.code,
          name: it.product.name,
          unit: it.product.unit.name,
          wholeQuantity: num(it.wholeQuantity),
          looseUnit: it.product.recipeUnit?.name ?? it.product.unit.name,
          looseQuantity: num(it.looseQuantity),
          receivedWholeQuantity: it.receivedWholeQuantity == null ? null : num(it.receivedWholeQuantity),
          receivedLooseQuantity: it.receivedLooseQuantity == null ? null : num(it.receivedLooseQuantity),
          supplier: it.supplier?.name ?? null,
          costPrice: num(it.costPrice),
          note: it.note,
        })),
        finishedItems: t.finishedItems.map((it) => ({
          code: it.finishedGoodItem.code,
          name: it.finishedGoodItem.name,
          unit: it.finishedGoodItem.unit.name,
          quantity: num(it.quantity),
          receivedQuantity: it.receivedQuantity == null ? null : num(it.receivedQuantity),
          note: it.note,
        })),
      })),
    );
  },
});
