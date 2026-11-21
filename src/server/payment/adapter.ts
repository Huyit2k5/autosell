import QRCode from "qrcode";
import { AppError } from "../errors";

export type PaymentReference = { id: string; orderId: string; amount: number };

export interface PaymentAdapter {
  readonly provider: string;
  present(request: PaymentReference, origin: string): Promise<{ url: string; qr: string }>;
}

export class MockPaymentAdapter implements PaymentAdapter {
  readonly provider = "MOCK";

  async present(request: PaymentReference, origin: string) {
    const url = new URL(`/pay/${request.id}`, origin).href;
    return { url, qr: await QRCode.toDataURL(url, { width: 240, margin: 2 }) };
  }

}

export function mockPayments() {
  if (process.env.PAYMENT_MODE !== "mock") throw new AppError(503, "Thanh toán mô phỏng đang tắt.");
  return new MockPaymentAdapter();
}
