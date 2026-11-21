"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, errorMessage } from "@/lib/client";
import { money, SHOP_PATH } from "@/lib/domain";
import { ShopHeader } from "./shop-shell";

type Payment = {
  orderCode: string; amount: number; status: "PENDING" | "PAID" | "FAILED";
  orderStatus: string; canSimulate: boolean; qr?: string;
};

export function MockPayment({ id }: { id: string }) {
  const endpoint = `/api/payments/${encodeURIComponent(id)}`;
  const [payment, setPayment] = useState<Payment>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<Payment>(endpoint, "GET", undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) setPayment(value);
    }).catch(error => {
      if (!controller.signal.aborted) setProblem(errorMessage(error));
    });
    return () => controller.abort();
  }, [endpoint]);

  async function simulate(outcome: "PAID" | "FAILED") {
    setBusy(true);
    setProblem("");
    try {
      await api(`/api/mock-provider/${encodeURIComponent(id)}/simulate`, "POST", { outcome });
      setPayment(await api<Payment>(endpoint, "GET"));
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <><ShopHeader /><main className="shell interior">
    <div className="page-intro"><Link href={SHOP_PATH}>Thực đơn</Link><h1>Thanh toán mô phỏng</h1></div>
    <section className="panel payment-card" aria-label="Chi tiết thanh toán">
      {problem && <p className="alert" role="alert">{problem}</p>}
      {!payment && !problem && <p role="status">Đang tải yêu cầu thanh toán…</p>}
      {payment && <>
        <div className="section-head"><h2>{payment.orderCode}</h2><strong>{money(payment.amount)}</strong></div>
        <p role="status">{payment.status === "PAID" ? "Đã nhận thanh toán" : payment.orderStatus === "CANCELLED" ? "Đơn đã hủy" :
          payment.status === "FAILED" ? "Thanh toán chưa thành công. Liên hệ quán để thử lại." : "Yêu cầu thanh toán đang chờ."}</p>
        {payment.qr && <img className="payment-qr" src={payment.qr} width="240" height="240" alt="Mã QR thanh toán mô phỏng" />}
        {payment.canSimulate && <><p>Mô phỏng sự kiện thanh toán. Không thu tiền thật.</p>
          <button className="button block" disabled={busy} type="button" onClick={() => void simulate("PAID")}>Mô phỏng khách đã thanh toán</button>
          <button className="button secondary block" disabled={busy} type="button" onClick={() => void simulate("FAILED")}>Mô phỏng thanh toán thất bại</button>
        </>}
        <Link href={SHOP_PATH + "#shop-chat"} className="text-link">Quay lại hội thoại</Link>
      </>}
    </section>
  </main></>;
}
