import { Router } from "express";
import { requirePermission } from "../../middleware/auth";
import { parsePagination } from "../../utils/pagination";
import { invoiceProcessingCreateSchema, invoiceProcessingUpdateSchema } from "./invoiceProcessing.schemas";
import {
  createInvoiceProcessing,
  deleteInvoiceProcessing,
  getInvoiceProcessing,
  listInvoiceProcessings,
  updateInvoiceProcessing,
} from "./invoiceProcessing.service";

export const invoiceProcessingRouter = Router();

invoiceProcessingRouter.get("/", requirePermission("INVOICE_PROCESSING"), async (req, res) => {
  const { skip, take, page, pageSize } = parsePagination(req, 20);
  const { items, total } = await listInvoiceProcessings(skip, Math.min(take, 20));
  res.json({ items, total, page, pageSize: Math.min(pageSize, 20) });
});

invoiceProcessingRouter.get("/:id", requirePermission("INVOICE_PROCESSING"), async (req, res) => {
  res.json(await getInvoiceProcessing(req.params.id as string));
});

invoiceProcessingRouter.post("/", requirePermission("INVOICE_PROCESSING"), async (req, res) => {
  const data = invoiceProcessingCreateSchema.parse(req.body);
  const created = await createInvoiceProcessing(data.from, data.to, req.user!.id);
  res.status(201).json(created);
});

invoiceProcessingRouter.put("/:id", requirePermission("INVOICE_PROCESSING"), async (req, res) => {
  const data = invoiceProcessingUpdateSchema.parse(req.body);
  res.json(await updateInvoiceProcessing(req.params.id as string, data));
});

invoiceProcessingRouter.delete("/:id", requirePermission("INVOICE_PROCESSING"), async (req, res) => {
  await deleteInvoiceProcessing(req.params.id as string);
  res.status(204).end();
});
