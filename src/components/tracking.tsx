"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, MapPin, ReceiptText } from "lucide-react";
import { api, errorMessage } from "@/lib/client";
import { CHAT_ORDER_STEPS, money, ORDER_STEPS, SHOP_PATH, STATUSES, STORE_SLUG, time, type Order, type Store } from "@/lib/domain";
import { Empty, Lines, Status } from "./common";
import { lastOrder } from "./cart-store";
import { ShopHeader } from "./shop-shell";

export function RecentOrder() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const id = lastOrder();
    if (id) router.replace(`/track/${id}`);
    else setChecked(true);
  }, [router]);
  return <><ShopHeader /><main className="shell interior">
    {checked ? <Empty title="Chưa có đơn gần đây" text="Đơn mới nhất của bạn trên trình duyệt này sẽ xuất hiện tại đây."><Link className="button" href={SHOP_PATH}>Xem thực đơn</Link></Empty> : <p role="status">Đang tìm đơn hàng…</p>}
  </main></>;
}

export function Tracking({ id }: { id: string }) {
  const [record, setRecord] = useState<{ order: Order; store: Store }>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const next = await api<typeof record>(`/api/shop/${STORE_SLUG}/orders/${encodeURIComponent(id)}`, "GET", undefined, controller.signal);
        if (!controller.signal.aborted) { setRecord(next); setProblem(""); }
      } catch (error) {
        if (!controller.signal.aborted) setProblem(errorMessage(error));
      } finally { loading = false; }
    }
    void refresh();
    const refreshIfVisible = () => { if (!document.hidden) void refresh(); };
    const timer = setInterval(refreshIfVisible, 4000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refreshIfVisible); };
  }, [id]);
  const order = record?.order;
  const store = record?.store;
  const steps = order?.source === "MENU" ? ORDER_STEPS : CHAT_ORDER_STEPS;
  const reached = order ? steps.findIndex(step => step === (order.status === "PAYMENT_FAILED" ? "PAYMENT_PENDING" : order.status)) : -1;

  return <><ShopHeader name={store?.name} /><main className="shell interior">
    <div className="page-intro"><Link href={SHOP_PATH}>Thực đơn</Link><h1>Theo dõi đơn hàng</h1></div>
    {problem && <div className="alert" role="alert">{problem}</div>}
    {!order || !store ? !problem && <p role="status">Đang tải đơn hàng…</p> :
      <div className="checkout-grid">
        <section className="panel"><div className="section-head"><h2>Tiến trình đơn</h2><Status value={order.status} /></div>
          {order.status === "CANCELLED" ? <div className="alert">{order.reason || "Quán đã hủy đơn."}</div> :
            <ol className="timeline">{steps.map((step, index) => {
              const event = order.history?.find(item => item.status === step);
              return <li key={step} className={index <= reached ? "reached" : ""} aria-current={index === reached ? "step" : undefined}>
                <span className="timeline-dot">{index <= reached && <Check size={15} />}</span>
                <div><strong>{STATUSES[step].label}</strong>{event && <small>{time(event.time)}</small>}</div>
              </li>;
            })}</ol>}
        </section>
        <section className="panel">
          <div className="code-card"><ReceiptText size={24} /><div><small>Mã nhận đồ</small><strong>{order.code}</strong></div></div>
          <p className="metadata"><MapPin size={17} />{store.address}</p>
          <Lines items={order.items} />
          <div className="total-row"><strong>Tổng tiền</strong><strong>{money(order.total)}</strong></div>
          {order.source === "MENU" ? <p className="metadata">{order.status === "COMPLETED" ? "Đã thanh toán tiền mặt tại quầy." : "Thanh toán tiền mặt khi nhận đồ."}</p>
            : order.paymentId && order.status === "PAYMENT_PENDING" && <Link className="button block" href={`/pay/${order.paymentId}`}>Mở QR thanh toán</Link>}
        </section>
      </div>}
  </main></>;
}
