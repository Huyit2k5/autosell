"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ClipboardList, RefreshCw, X } from "lucide-react";
import { api, errorMessage } from "@/lib/client";
import { money, time, type Order, type OrderStatus } from "@/lib/domain";
import { Empty, Lines, Status } from "./common";

const stages = [
  { value: "", label: "Tất cả" },
  { value: "PENDING_CONFIRMATION", label: "Chờ xác nhận" },
  { value: "CONFIRMED", label: "Đã xác nhận" },
  { value: "PAYMENT_PENDING", label: "Chờ thanh toán" },
  { value: "PAYMENT_FAILED", label: "Thanh toán lỗi" },
  { value: "PAID", label: "Đã thanh toán" },
  { value: "PREPARING", label: "Đang pha" },
  { value: "READY", label: "Chờ giao" },
];
const action: Partial<Record<OrderStatus, { label: string; to: OrderStatus }>> = {
  PENDING_CONFIRMATION: { label: "Xác nhận đơn", to: "CONFIRMED" },
  CONFIRMED: { label: "Bắt đầu pha", to: "PREPARING" },
  PAYMENT_FAILED: { label: "Tạo yêu cầu thanh toán mới", to: "PAYMENT_PENDING" },
  PAID: { label: "Bắt đầu pha", to: "PREPARING" },
  PREPARING: { label: "Sẵn sàng nhận", to: "READY" },
  READY: { label: "Đã thu tiền và giao đồ", to: "COMPLETED" },
};
const final = (order: Order) => order.status === "COMPLETED" || order.status === "CANCELLED";

export function OrderDetail({ order }: { order: Order }) {
  return <>
    <div className="section-head"><div><h2>{order.code}</h2><p>{order.customerName} · {time(order.createdAt)}</p></div><Status value={order.status} /></div>
    {order.note && <p className="note"><strong>Ghi chú:</strong> {order.note}</p>}
    {order.reason && <p className="alert">{order.reason}</p>}
    <Lines items={order.items} />
    {order.discount > 0 && <><div className="chat-price"><span>Tiền hàng</span><span>{money(order.subtotal)}</span></div>
      <div className="chat-price"><span>Giảm {order.promotionCode}</span><span>−{money(order.discount)}</span></div></>}
    <div className="total-row"><strong>Tổng tiền</strong><strong>{money(order.total)}</strong></div>
    {order.paymentId && order.status === "PAYMENT_PENDING" && <Link className="text-link" href={`/pay/${order.paymentId}`}>Xem QR thanh toán mô phỏng</Link>}
  </>;
}

export function Inbox({ initial }: { initial: Order[] }) {
  const [orders, setOrders] = useState(initial);
  const [selected, setSelected] = useState<string>();
  const [finished, setFinished] = useState<Order>();
  const [stage, setStage] = useState("");
  const [problem, setProblem] = useState("");
  const [syncProblem, setSyncProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"cancel" | "collect">();
  const [reason, setReason] = useState("");
  const latestRequest = useRef(0);
  const takingAction = useRef(false);
  const shown = orders.filter(order => !stage || order.status === stage);
  const order = selected ? orders.find(order => order.id === selected) ?? (finished?.id === selected ? finished : undefined) : shown[0];
  const next = order && action[order.status];
  const canCancel = order && (order.source === "MENU" || !["PAID", "PREPARING", "READY"].includes(order.status));

  async function reload(signal?: AbortSignal) {
    if (takingAction.current) return;
    const sequence = ++latestRequest.current;
    try {
      const result = await api<Order[]>("/api/inbox", "GET", undefined, signal);
      if (sequence === latestRequest.current && !signal?.aborted) { setOrders(result); setSyncProblem(""); }
    } catch (error) { if (sequence === latestRequest.current && !signal?.aborted) setSyncProblem(errorMessage(error)); }
  }

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => { if (!document.hidden) void reload(controller.signal); };
    const timer = setInterval(refresh, 4000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);

  async function move(to: OrderStatus) {
    if (!order || takingAction.current) return;
    takingAction.current = true;
    latestRequest.current++;
    setBusy(true);
    setProblem("");
    setSelected(order.id);
    try {
      const endpoint = `/api/orders/${order.id}`;
      const version = { expected_order_version: order.version };
      let result: Order;
      if (to === "CONFIRMED" && order.source !== "MENU") {
        const approval = await api<{ approval_nonce: string }>(`${endpoint}/approval`, "POST", version);
        result = await api<Order>(`${endpoint}/confirm`, "POST", { ...version, approval_nonce: approval.approval_nonce });
      } else if (to === "PAYMENT_PENDING") {
        await api(`${endpoint}/payment-request`, "POST", version);
        result = await api<Order>(endpoint, "GET");
      } else {
        result = await api<Order>(`${endpoint}/transition`, "POST", { to, version: order.version, ...(to === "CANCELLED" ? { reason: reason.trim() } : {}) });
      }
      setOrders(current => final(result) ? current.filter(item => item.id !== result.id) : current.map(item => item.id === result.id ? result : item));
      if (final(result)) setFinished(result);
      setConfirm(undefined);
      setReason("");
    } catch (error) { setProblem(errorMessage(error)); }
    finally { takingAction.current = false; setBusy(false); void reload(); }
  }

  return <>
    <div className="page-intro seller-intro"><div><h1>Hộp đơn</h1><p>Nhận đơn, theo dõi pha chế và giao tại quầy.</p></div>
      <button className="button secondary" type="button" onClick={() => void reload()}><RefreshCw size={17} /> Làm mới</button>
    </div>
    <div className="category-row queue-filters" aria-label="Lọc hàng đợi">
      {stages.map(row => <button key={row.value} type="button" className={stage === row.value ? "selected" : ""} aria-pressed={stage === row.value}
        onClick={() => { setStage(row.value); setSelected(undefined); setProblem(""); setConfirm(undefined); setReason(""); }}>
        {row.label} <b>{orders.filter(order => !row.value || order.status === row.value).length}</b>
      </button>)}
    </div>
    {syncProblem && <div className="alert" role="alert">{syncProblem}</div>}
    <div className={`inbox-grid${selected && order ? " show-detail" : ""}`}>
      <section className="panel queue-panel" aria-label="Danh sách đơn">
        <div className="section-head"><h2><ClipboardList size={19} /> Đang xử lý</h2></div>
        {shown.length ? <div className="queue-list">{shown.map(item =>
          <button type="button" className={order?.id === item.id ? "active" : ""} aria-pressed={order?.id === item.id}
            key={item.id} onClick={() => { setSelected(item.id); setProblem(""); setConfirm(undefined); setReason(""); }}>
            <div><strong>{item.customerName}</strong><strong>{money(item.total)}</strong></div>
            <div><span>{item.code}</span><span>{time(item.createdAt)}</span></div><Status value={item.status} />
          </button>)}</div> : <Empty title="Không có đơn" text="Đơn mới sẽ xuất hiện ở đây." />}
      </section>
      <section className="panel queue-detail" aria-label="Chi tiết đơn">
        {order ? <>
          <button type="button" className="button secondary mobile-inbox-back" onClick={() => setSelected(undefined)}>Danh sách đơn</button>
          <OrderDetail order={order} />
          {problem && <div className="alert" role="alert">{problem}</div>}
          {!final(order) && <>
            {confirm ? <div className="confirm-box">
              <div className="section-head"><h3>{confirm === "collect" ? "Xác nhận đã thu tiền" : "Lý do hủy đơn"}</h3><button type="button" aria-label="Đóng xác nhận" className="icon-button" onClick={() => setConfirm(undefined)}><X size={18} /></button></div>
              {confirm === "cancel" ? <label>Nội dung gửi khách<textarea value={reason} maxLength={200} onChange={event => setReason(event.target.value)} /></label> :
                <p>Đã đối chiếu mã {order.code}, thu {money(order.total)} tiền mặt và giao đồ.</p>}
              <button type="button" className={confirm === "cancel" ? "button danger" : "button"} disabled={busy || (confirm === "cancel" && !reason.trim())}
                onClick={() => void move(confirm === "collect" ? "COMPLETED" : "CANCELLED")}>{confirm === "collect" ? "Xác nhận đã thu và giao" : "Xác nhận hủy đơn"}</button>
            </div> : <div className="actions">
              {next && <button type="button" className="button" disabled={busy} onClick={() => {
                if (order.status === "READY" && order.source === "MENU") setConfirm("collect");
                else void move(next.to);
              }}>{order.status === "READY" && order.source !== "MENU" ? "Đã giao đồ" : next.label}</button>}
              {canCancel && <button type="button" className="button danger" disabled={busy} onClick={() => setConfirm("cancel")}>{order.status === "PENDING_CONFIRMATION" ? "Từ chối" : "Hủy đơn"}</button>}
            </div>}
          </>}
        </> : <Empty title="Chọn một đơn" text="Chi tiết món, tùy chọn và tổng tiền sẽ xuất hiện ở đây." />}
      </section>
    </div>
  </>;
}
