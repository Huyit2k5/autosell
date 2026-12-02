"use client";

import Link from "next/link";
import { Bot, History, MessageCircle, Mic, Plus, Send, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CHAT_TOOL_LABELS, type ChatAction, type ChatEvent, type ChatProduct, type ChatProposal, type ChatState } from "@/lib/chat";
import { api, errorMessage } from "@/lib/client";
import { money, type Order } from "@/lib/domain";
import { nutritionLabel } from "@/lib/nutrition";
import { Lines, Status } from "./common";
import { currentCart, saveLastOrder, setCart, useCart } from "./cart-store";

const blank: ChatState = { conversationId: null, messages: [], order: null, sessions: [] };
const actionStatus: Record<ChatAction["status"], string> = {
  RUNNING: "Đang thực hiện", OK: "Đã xử lý", REJECTED: "Đã từ chối", ERROR: "Có lỗi",
};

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

function ChatOrder({ order, shop, busy, submitting, onSubmit }: {
  order: Order; shop: boolean; busy: boolean; submitting: boolean; onSubmit: () => void;
}) {
  const needsReview = shop && order.status === "CUSTOMER_DRAFT";
  const paymentId = shop && order.status === "PAYMENT_PENDING" ? order.paymentId : undefined;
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
    {needsReview && <>
      <div className="chat-order-detail"><span>Tên nhận đồ</span><span>{order.customerName}</span></div>
      {order.note && <div className="chat-order-detail"><span>Ghi chú</span><span>{order.note}</span></div>}
    </>}
    {order.discount > 0 && <><div className="chat-price"><span>Tiền hàng</span><span>{money(order.subtotal)}</span></div>
      <div className="chat-price"><span>Giảm {order.promotionCode}</span><span>−{money(order.discount)}</span></div></>}
    <div className="total-row"><strong>Tổng tiền</strong><strong>{money(order.total)}</strong></div>
    {paymentId && qr?.id === paymentId && <img className="chat-qr" src={qr.image} width="132" height="132" alt="Mã QR thanh toán mô phỏng" />}
    <div className="chat-order-links">
      {needsReview && <button type="button" className="button block" disabled={busy} onClick={onSubmit}>
        <Send size={16} aria-hidden="true" /> {submitting ? "Đang gửi đơn…" : "Gửi đơn cho quán"}
      </button>}
      {shop && !needsReview && <Link href={`/track/${order.id}`} className="text-link">Theo dõi đơn</Link>}
      {!shop && <Link href="/inbox" className="text-link">Mở hộp đơn</Link>}
      {order.paymentId && order.status === "PAYMENT_PENDING" && <Link href={`/pay/${order.paymentId}`} className="button">Mở QR thanh toán</Link>}
    </div>
  </section>;
}

// Browser speech recognition (Chrome, Edge, Safari); the audio goes to the browser vendor, and the button is hidden elsewhere.
interface Recognizer { lang: string; interimResults: boolean; start(): void; stop(): void; onend: (() => void) | null; onerror: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null }
function useDictation(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognizer = useRef<Recognizer | null>(null);
  const latest = useRef(onText);
  latest.current = onText;
  useEffect(() => {
    const Ctor = (window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer });
    setSupported(Boolean(Ctor.SpeechRecognition ?? Ctor.webkitSpeechRecognition));
    return () => recognizer.current?.stop();
  }, []);
  function toggle() {
    if (listening) { recognizer.current?.stop(); return; }
    const Ctor = (window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer });
    const next = new (Ctor.SpeechRecognition ?? Ctor.webkitSpeechRecognition!)();
    next.lang = "vi-VN";
    next.interimResults = false;
    next.onresult = event => latest.current(Array.from(event.results, row => row[0].transcript).join(" ").trim());
    next.onend = next.onerror = () => { setListening(false); recognizer.current = null; };
    recognizer.current = next;
    setListening(true);
    next.start();
  }
  return { supported, listening, toggle };
}

// Replies are Markdown (tables, bold); raw HTML is never rendered and images are dropped.
function Reply({ text }: { text: string }) {
  return <div className="chat-message chat-markdown"><Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{text}</Markdown></div>;
}

// Sits at the end of the chat log (not a modal), so the conversation stays visible.
function CartUpdated({ onClose }: { onClose: () => void }) {
  const count = useCart().reduce((sum, item) => sum + item.quantity, 0);
  return <section className="chat-cart-notice" aria-label="Giỏ hàng đã cập nhật">
    <strong>Đã cập nhật giỏ hàng · {count} ly</strong>
    <p>Kiểm tra món, nhập tên nhận đồ rồi gửi đơn cho quán ở trang giỏ hàng.</p>
    <div className="chat-order-links">
      <button type="button" className="button secondary" onClick={onClose}>Mua tiếp</button>
      <Link className="button" href="/cart" onClick={onClose}>Về giỏ hàng</Link>
    </div>
  </section>;
}

// The assistant never writes by itself: the owner's tap here sends the same request as the Products page.
function ProposalCard({ proposal }: { proposal: ChatProposal }) {
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "skipped">("idle");
  const [problem, setProblem] = useState("");
  const keys = useRef({ stock: crypto.randomUUID() });
  const created = useRef<string | undefined>(undefined);
  async function confirm() {
    setStatus("busy");
    setProblem("");
    try {
      if (proposal.kind === "STOCK") {
        await api(`/api/products/${proposal.productId}/stock-adjustments`, "POST", { delta: proposal.delta, reason: proposal.reason, requestKey: keys.current.stock });
      } else {
        created.current ??= (await api<{ id: string }>("/api/products", "POST", proposal.payload)).id;
        if (proposal.initialStock > 0) {
          await api(`/api/products/${created.current}/stock-adjustments`, "POST", { delta: proposal.initialStock, reason: "Tồn đầu khi thêm món", requestKey: keys.current.stock });
        }
      }
      setStatus("done");
    } catch (error) { setProblem(errorMessage(error)); setStatus("idle"); }
  }
  return <section className="chat-proposal" aria-label="Đề xuất của trợ lý">
    {proposal.kind === "STOCK"
      ? <p><strong>{proposal.name}</strong>: tồn {proposal.stock} → {proposal.stock + proposal.delta} ly ({proposal.delta > 0 ? "+" : ""}{proposal.delta}). {proposal.reason}</p>
      : <p><strong>Thêm món {proposal.name}</strong> · {proposal.category} · {money(proposal.price)}{proposal.initialStock > 0 && ` · nhập đầu ${proposal.initialStock} ly`}{proposal.description && <><br />{proposal.description}</>}</p>}
    {problem && <p className="alert" role="alert">{problem}</p>}
    {status === "done" ? <p role="status">{proposal.kind === "STOCK" ? "Đã cập nhật tồn kho." : "Đã thêm món vào menu."}</p>
      : status === "skipped" ? <p>Đã bỏ qua đề xuất này.</p>
      : <div className="chat-order-links">
        <button type="button" className="button" disabled={status === "busy"} onClick={() => { void confirm(); }}>{status === "busy" ? "Đang lưu…" : "Xác nhận"}</button>
        <button type="button" className="button secondary" disabled={status === "busy"} onClick={() => setStatus("skipped")}>Bỏ qua</button>
      </div>}
  </section>;
}

export function AgentChat({ endpoint, sellerRole, visible = true }: { endpoint: string; sellerRole?: "STAFF" | "OWNER"; visible?: boolean }) {
  const seller = sellerRole !== undefined;
  const owner = sellerRole === "OWNER";
  const [state, setState] = useState(blank);
  const [draft, setDraft] = useState("");
  const dictation = useDictation(text => setDraft(value => (value ? value.trimEnd() + " " : "") + text));
  const [reply, setReply] = useState("");
  const [products, setProducts] = useState<ChatProduct[]>([]);
  const [actions, setActions] = useState<ChatAction[]>([]);
  const [progress, setProgress] = useState("");
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState(false);
  const [request, setRequest] = useState<"message" | "order" | null>(null);
  const [cartDialog, setCartDialog] = useState(false);
  const [proposals, setProposals] = useState<ChatProposal[]>([]);
  // Set by "Phiên mới": the next message opens a new session instead of continuing this one.
  const fresh = useRef(false);
  const [showSessions, setShowSessions] = useState(false);
  const active = useRef<AbortController | null>(null);
  const requestVersion = useRef(0);
  const history = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<ChatState>(endpoint, "GET", undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) { setState(value); setActions(value.actions ?? []); }
    }).catch(error => {
      if (!controller.signal.aborted) setProblem(errorMessage(error));
    }).finally(() => { if (!controller.signal.aborted) setReady(true); });
    return () => { controller.abort(); active.current?.abort(); };
  }, [endpoint]);

  const sessionId = state.conversationId;
  const stateUrl = (id: string | null) => id ? `${endpoint}?c=${id}` : endpoint;
  const orderId = state.order?.id;
  const orderStatus = state.order?.status;
  useEffect(() => {
    if (seller || !visible || !orderId || orderStatus === "COMPLETED" || orderStatus === "CANCELLED") return;
    const controller = new AbortController();
    let checking = false;
    async function refresh() {
      if (document.hidden || active.current || checking) return;
      checking = true;
      const version = requestVersion.current;
      try {
        const value = await api<ChatState>(stateUrl(sessionId), "GET", undefined, controller.signal);
        if (!controller.signal.aborted && version === requestVersion.current) setState(value);
      } catch { /* Keep the visible state until the next poll. */ }
      finally { checking = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 3500);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [endpoint, orderId, orderStatus, seller, visible, sessionId]);

  useEffect(() => {
    const element = history.current;
    if (visible && element) element.scrollTop = element.scrollHeight;
  }, [state.messages, reply, products, orderId, orderStatus, visible, cartDialog]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!ready || !message || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    requestVersion.current += 1;
    const id = crypto.randomUUID();
    setRequest("message");
    setDraft("");
    setReply("");
    setProgress("");
    setProblem("");
    setProducts([]);
    setProposals([]);
    setCartDialog(false);
    const startsNew = fresh.current;
    setState(value => ({ ...value, messages: [...value.messages, { id, role: "USER", content: message }] }));
    let accepted = false;
    let shownOrder: Order | undefined;
    let cartChanged = false;
    try {
      const cart = seller ? [] : currentCart();
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, ...(cart.length ? { cart } : {}),
          ...(startsNew ? { newSession: true } : state.conversationId ? { conversationId: state.conversationId } : {}) }), signal: controller.signal });
      accepted = response.ok;
      if (accepted) fresh.current = false;
      await readStream(response, update => {
        switch (update.type) {
          case "text": setReply(text => text + update.text); break;
          case "progress": setProgress(update.label); break;
          case "products": setProducts(update.products); break;
          case "action": setActions(value => [...value.filter(item => item.id !== update.action.id), update.action].slice(-40)); break;
          case "order":
            shownOrder = update.order;
            setState(value => ({ ...value, order: update.order }));
            if (!seller && update.order.status !== "CUSTOMER_DRAFT") saveLastOrder(update.order.id);
            break;
          case "cart": setCart(update.items); cartChanged = true; break;
          case "proposal": setProposals(value => [...value, update.proposal]); break;
          case "error": setProblem(update.message); break;
        }
      });
      const stored = await api<ChatState>(endpoint, "GET", undefined, controller.signal);
      setState({ ...stored, order: seller && shownOrder ? shownOrder : stored.order });
      if (seller) setActions(stored.actions ?? []);
      setReply("");
      if (cartChanged) setCartDialog(true);
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(error instanceof Error ? error.message : errorMessage(error));
      if (!accepted) {
        setDraft(message);
        setState(value => ({ ...value, messages: value.messages.filter(item => item.id !== id) }));
      }
    } finally {
      if (active.current === controller) { active.current = null; setRequest(null); setProgress(""); }
    }
  }

  async function submitOrder() {
    const order = state.order;
    if (seller || !ready || active.current || order?.status !== "CUSTOMER_DRAFT") return;
    const controller = new AbortController();
    active.current = controller;
    requestVersion.current += 1;
    setRequest("order");
    setProblem("");
    try {
      const submitted = await api<{ order: Order }>(`${endpoint}/orders/${order.id}/submit`, "POST", { version: order.version }, controller.signal);
      setState(value => ({ ...value, order: submitted.order }));
      saveLastOrder(submitted.order.id);
    } catch (error) {
      if (controller.signal.aborted) return;
      const stored = await api<ChatState>(endpoint, "GET", undefined, controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      if (stored) setState(stored);
      if (stored?.order?.id === order.id && stored.order.status !== "CUSTOMER_DRAFT") {
        saveLastOrder(order.id);
      } else {
        setProblem(errorMessage(error));
      }
    } finally {
      if (active.current === controller) { active.current = null; setRequest(null); }
    }
  }

  function newSession() {
    if (active.current) return;
    fresh.current = true;
    requestVersion.current += 1;
    setState(value => ({ ...blank, sessions: value.sessions }));
    setReply(""); setProducts([]); setProposals([]); setActions([]); setProblem(""); setCartDialog(false); setDraft("");
  }
  async function openSession(id: string) {
    if (active.current || !id || id === state.conversationId) return;
    requestVersion.current += 1;
    setProblem("");
    try {
      const value = await api<ChatState>(`${endpoint}?c=${id}`, "GET");
      fresh.current = false;
      setState(value); setActions(value.actions ?? []); setReply(""); setProducts([]); setProposals([]); setCartDialog(false);
    } catch (error) { setProblem(errorMessage(error)); }
  }

  const visibleReply = reply.trim();
  return <div className={seller ? "assistant-workspace" : undefined}>
    <section className="panel chat-panel" aria-labelledby={seller ? "assistant-chat-title" : "shop-chat-title"}>
      <div className="chat-heading"><span className="brand-mark"><Bot size={20} /></span><div>
        <h2 id={seller ? "assistant-chat-title" : "shop-chat-title"}>{seller ? "Chat vận hành" : "Hỏi và đặt món"}</h2>
        <p>{seller ? owner ? "Tra món, sửa đơn nháp, xem doanh thu, chỉnh tồn kho và thêm món mới." : "Tra món, kiểm tra tồn kho và sửa đơn nháp."
          : "Nhắn món bạn muốn. Trợ lý thêm vào giỏ để bạn kiểm tra rồi tự gửi đơn."}</p>
      </div></div>
      <div className="chat-sessions">
        <button type="button" className="icon-button" aria-label="Phiên mới" title="Phiên mới" onClick={() => { newSession(); setShowSessions(false); }}
          disabled={!ready || request !== null || (!state.messages.length && !state.conversationId)}><Plus size={17} aria-hidden="true" /></button>
        <button type="button" className="icon-button" aria-label="Chọn phiên cũ" title="Phiên cũ" aria-expanded={showSessions}
          disabled={!ready || request !== null || !state.sessions.length} onClick={() => setShowSessions(value => !value)}><History size={17} aria-hidden="true" /></button>
        {showSessions && <ul className="chat-session-list" aria-label="Các phiên chat gần đây">
          {state.sessions.map(item => <li key={item.id}>
            <button type="button" aria-current={item.id === state.conversationId} onClick={() => { void openSession(item.id); setShowSessions(false); }}>
              <span>{item.title}</span><small>{new Date(item.updatedAt).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small>
            </button></li>)}
        </ul>}
      </div>
      <div ref={history} className="chat-history" role="log" aria-label="Hội thoại">
        {!state.messages.length && ready && <p className="chat-empty"><MessageCircle size={18} />{seller ? "Bạn muốn kiểm tra đơn nào?" : "Bạn muốn uống gì hôm nay?"}</p>}
        {state.messages.map(item => item.role === "ASSISTANT" ? <Reply key={item.id} text={item.content.trim()} />
          : <p className="chat-message from-user" key={item.id}>{item.content}</p>)}
        {visibleReply && <Reply text={visibleReply} />}
        {products.length > 0 && <ul className="chat-products" aria-label="Món tìm được">{products.map(item => <li key={item.id}>
          <span>{item.name}{item.estimate && <small className="nutrition-note">{nutritionLabel(item.estimate)}</small>}</span>
          <strong>{item.available ? money(item.price) : "Hết hàng"}</strong>
        </li>)}</ul>}
        {proposals.map((item, index) => <ProposalCard key={`${state.conversationId}-${index}`} proposal={item} />)}
        {state.order && <ChatOrder order={state.order} shop={!seller} busy={!ready || request !== null}
          submitting={request === "order"} onSubmit={() => { void submitOrder(); }} />}
        {cartDialog && <CartUpdated onClose={() => setCartDialog(false)} />}
      </div>
      {request === "message" && <p className="chat-progress" role="status">{progress || "Đang trả lời…"}</p>}
      {problem && <p className="alert chat-alert" role="alert">{problem}</p>}
      <form className="chat-form" onSubmit={send}>
        <label className="chat-input">Tin nhắn<textarea rows={2} value={draft} maxLength={1600} enterKeyHint="send"
          placeholder={seller ? owner ? "Ví dụ: Doanh thu hôm nay?" : "Ví dụ: Trà đào còn bao nhiêu ly?"
            : "Ví dụ: 2 trà sữa trân châu ít ngọt"}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            event.preventDefault();
            if (!event.repeat) event.currentTarget.form?.requestSubmit();
          }} /></label>
        <div className="chat-buttons">
          {dictation.supported && <button type="button" className={`button secondary chat-mic${dictation.listening ? " listening" : ""}`} onClick={dictation.toggle}
            aria-pressed={dictation.listening} aria-label={dictation.listening ? "Dừng ghi âm" : "Nhập bằng giọng nói"}>
            {dictation.listening ? <Square size={16} /> : <Mic size={16} />}</button>}
          <button className="button" type="submit" disabled={!ready || request !== null || !draft.trim()}><Send size={16} /> Gửi</button>
        </div>
      </form>
    </section>
    {seller && <aside className="panel chat-actions" aria-labelledby="chat-actions-title">
      <h2 id="chat-actions-title">Agent Actions</h2>
      {actions.length ? <ol>{actions.map(item => <li key={item.id}>
        <strong>{CHAT_TOOL_LABELS[item.name] ?? "Thao tác trợ lý"}</strong>
        <span className={`chat-action-${item.status.toLowerCase()}`}>{actionStatus[item.status]}</span>
      </li>)}</ol> : <p>Thao tác sẽ xuất hiện ở đây khi trợ lý sử dụng công cụ.</p>}
    </aside>}
  </div>;
}
