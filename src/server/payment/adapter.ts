import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { z } from "zod";
import { AppError } from "../errors";

const eventSchema = z.strictObject({
  eventId: z.string().min(1).max(100).regex(/^[\w:-]+$/),
  paymentId: z.uuid(), orderId: z.uuid(), amount: z.number().int().min(0).max(100000000),
  outcome: z.enum(["PAID", "FAILED"]),
});
export type PaymentEvent = z.infer<typeof eventSchema>;
export type PaymentReference = { id: string; orderId: string; amount: number };

export interface PaymentAdapter {
  readonly provider: string;
  present(request: PaymentReference, origin: string): Promise<{ url: string; qr: string }>;
}

function webhookSecret() {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new AppError(503, "Thanh toán mô phỏng chưa được cấu hình.");
  return secret;
}

function signature(timestamp: string, raw: Buffer, secret: string) {
  return createHmac("sha256", secret).update(timestamp).update(".").update(raw).digest();
}

export function verifyPaymentEvent(raw: Buffer, timestamp: string | null, supplied: string | null, now = Date.now()) {
  const secret = webhookSecret();
  if (!timestamp || !/^\d{10}$/.test(timestamp) || Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) {
    throw new AppError(401, "Thời gian sự kiện thanh toán không hợp lệ.");
  }
  if (!supplied || !/^[0-9a-f]{64}$/i.test(supplied) || !timingSafeEqual(signature(timestamp, raw, secret), Buffer.from(supplied, "hex"))) {
    throw new AppError(401, "Chữ ký thanh toán không hợp lệ.");
  }
  let untrusted: unknown;
  try { untrusted = JSON.parse(raw.toString("utf8")); }
  catch { throw new AppError(400, "Dữ liệu thanh toán không hợp lệ."); }
  const parsed = eventSchema.safeParse(untrusted);
  if (!parsed.success) throw new AppError(422, "Dữ liệu thanh toán không hợp lệ.");
  return { event: parsed.data, payloadHash: createHash("sha256").update(raw).digest("hex") };
}

export class MockPaymentAdapter implements PaymentAdapter {
  readonly provider = "MOCK";

  async present(request: PaymentReference, origin: string) {
    const url = new URL(`/pay/${request.id}`, origin).href;
    return { url, qr: await QRCode.toDataURL(url, { width: 240, margin: 2 }) };
  }

  simulate(request: PaymentReference, outcome: PaymentEvent["outcome"], now = Date.now()) {
    const event: PaymentEvent = {
      eventId: `${request.id}:${outcome}`, paymentId: request.id, orderId: request.orderId, amount: request.amount, outcome,
    };
    const raw = Buffer.from(JSON.stringify(event));
    const timestamp = String(Math.floor(now / 1000));
    return { raw, timestamp, signature: signature(timestamp, raw, webhookSecret()).toString("hex") };
  }
}

export function mockPayments() {
  if (process.env.PAYMENT_MODE !== "mock") throw new AppError(503, "Thanh toán mô phỏng đang tắt.");
  webhookSecret();
  return new MockPaymentAdapter();
}
