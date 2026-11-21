"use client";

import Link from "next/link";
import { Bot, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type ChatEvent, type ChatProduct, type ChatState } from "@/lib/chat";
import { api, errorMessage } from "@/lib/client";
import { money, type Order } from "@/lib/domain";
import { Lines, Status } from "./common";
import { saveLastOrder } from "./cart-store";

const blank: ChatState = { conversationId: null, messages: [], order: null };
async function readStream(response: Response, onEvent: (event: ChatEvent) => void) {
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message || "Chưa gửi được tin nhắn.");
  }
  if (!response.body) throw new Error("Không nhận được phản hồi.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += chunk.value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line) as ChatEvent;
        if (event.type === "done") finished = true;
        onEvent(event);
      }
    }
  } finally { reader.releaseLock(); }
  if (!finished) throw new Error("Kết nối bị gián đoạn. Hãy xem lại hội thoại trước khi gửi lại.");
}

function ChatOrder({ order }: { order: Order }) {
  const paymentId = order.status === "PAYMENT_PENDING" ? order.paymentId : undefined;
  const [qr, setQr] = useState<{ id: string; image: string }>();
  useEffect(() => {
    if (!paymentId) return;
    const controller = new AbortController();
    api<{ qr?: string }>(`/api/payments/${paymentId}`, "GET", undefined, controller.signal).then(value => {
      if (value.qr && !controller.signal.aborted) setQr({ id: paymentId, image: value.qr });
    }).catch(() => { /* The payment page can still be opened directly. */ });
    return () => controller.abort();
  }, [paymentId]);

  return <section className="chat-order" aria-label="Đơn hàng trong hội thoại">
    <div className="section-head"><strong>{order.code}</strong><Status value={order.status} /></div>
    <Lines items={order.items} />
    {order.discount > 0 && <><div className="chat-price"><span>Tiền hàng</span><span>{money(order.subtotal)}</span></div>
      <div className="chat-price"><span>Giảm {order.promotionCode}</span><span>−{money(order.discount)}</span></div></>}
    <div className="total-row"><strong>Tổng tiền</strong><strong>{money(order.total)}</strong></div>
    {paymentId && qr?.id === paymentId && <img className="chat-qr" src={qr.image} width="132" height="132" alt="Mã QR thanh toán mô phỏng" />}
    <div className="chat-order-links">
      <Link href={`/track/${order.id}`} className="text-link">Theo dõi đơn</Link>
      {order.paymentId && order.status === "PAYMENT_PENDING" && <Link href={`/pay/${order.paymentId}`} className="button">Mở QR thanh toán</Link>}
    </div>
  </section>;
}

export function AgentChat({ endpoint }: { endpoint: string }) {
  const [state, setState] = useState(blank);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState("");
  const [products, setProducts] = useState<ChatProduct[]>([]);
  const [progress, setProgress] = useState("");
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const history = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<ChatState>(endpoint, "GET", undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) setState(value);
    }).catch(error => {
      if (!controller.signal.aborted) setProblem(errorMessage(error));
    }).finally(() => { if (!controller.signal.aborted) setReady(true); });
    return () => { controller.abort(); active.current?.abort(); };
  }, [endpoint]);

  const orderId = state.order?.id;
  const orderStatus = state.order?.status;
  useEffect(() => {
    if (!orderId || orderStatus === "COMPLETED" || orderStatus === "CANCELLED") return;
    const controller = new AbortController();
    let checking = false;
    async function refresh() {
      if (document.hidden || active.current || checking) return;
      checking = true;
      try {
        const value = await api<ChatState>(endpoint, "GET", undefined, controller.signal);
        if (!controller.signal.aborted && !active.current) setState(value);
      } catch { /* Keep the visible state until the next poll. */ }
      finally { checking = false; }
    }
    const timer = window.setInterval(refresh, 3500);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [endpoint, orderId, orderStatus]);

  useEffect(() => {
    const element = history.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [state.messages, reply, products, orderId, orderStatus]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const id = crypto.randomUUID();
    setSending(true);
    setDraft("");
    setReply("");
    setProgress("");
    setProblem("");
    setProducts([]);
    setState(value => ({ ...value, messages: [...value.messages, { id, role: "USER", content: message }] }));
    let accepted = false;
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }), signal: controller.signal });
      accepted = response.ok;
      await readStream(response, update => {
        switch (update.type) {
          case "text": setReply(text => text + update.text); break;
          case "progress": setProgress(update.label); break;
          case "products": setProducts(update.products); break;
          case "order":
            setState(value => ({ ...value, order: update.order }));
            saveLastOrder(update.order.id);
            break;
          case "error": setProblem(update.message); break;
        }
      });
      const stored = await api<ChatState>(endpoint, "GET", undefined, controller.signal);
      setState(stored);
      setReply("");
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(error instanceof Error ? error.message : errorMessage(error));
      if (!accepted) {
        setDraft(message);
        setState(value => ({ ...value, messages: value.messages.filter(item => item.id !== id) }));
      }
    } finally {
      if (active.current === controller) { active.current = null; setSending(false); setProgress(""); }
    }
  }

  return <div className="shop-chat" id="shop-chat">
    <section className="panel chat-panel" aria-labelledby="shop-chat-title">
      <div className="chat-heading"><span className="brand-mark"><Bot size={20} /></span><div>
        <h2 id="shop-chat-title">Hỏi và đặt món</h2>
        <p>Nhắn món bạn muốn. Quán sẽ duyệt đơn trước khi thanh toán.</p>
      </div></div>
      <div ref={history} className="chat-history" role="log" aria-label="Hội thoại">
        {!state.messages.length && ready && <p className="chat-empty"><MessageCircle size={18} />Bạn muốn uống gì hôm nay?</p>}
        {state.messages.map(item => <p className={`chat-message ${item.role === "USER" ? "from-user" : ""}`} key={item.id}>{item.content}</p>)}
        {reply && <p className="chat-message">{reply}</p>}
        {products.length > 0 && <ul className="chat-products" aria-label="Món tìm được">{products.map(item => <li key={item.id}>
          <span>{item.name}</span><strong>{item.available ? money(item.price) : "Hết hàng"}</strong>
        </li>)}</ul>}
        {state.order && <ChatOrder order={state.order} />}
      </div>
      {sending && <p className="chat-progress" role="status">{progress || "Đang trả lời…"}</p>}
      {problem && <p className="alert chat-alert" role="alert">{problem}</p>}
      <form className="chat-form" onSubmit={send}>
        <label className="chat-input">Tin nhắn<textarea rows={2} value={draft} maxLength={1600}
          placeholder="Ví dụ: 2 trà sữa trân châu ít ngọt"
          onChange={event => setDraft(event.target.value)} /></label>
        <button className="button" type="submit" disabled={!ready || sending || !draft.trim()}><Send size={16} /> Gửi</button>
      </form>
    </section>
  </div>;
}
