"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, MapPin, Pencil, Trash2 } from "lucide-react";
import { ApiError, api, errorMessage } from "@/lib/client";
import { cartKey, defaultChoice, money, SHOP_PATH, STORE_SLUG, type Order, type OrderLine, type Product, type Store } from "@/lib/domain";
import { nutritionLabel, type NutritionEstimate } from "@/lib/nutrition";
import { saveLastOrder, setCart, useCart } from "./cart-store";
import { Empty } from "./common";
import { DrinkImage, DrinkOptions } from "./menu";
import { ShopHeader } from "./shop-shell";
import { StorefrontChat } from "./storefront-chat";

type Quote = { accepting: boolean; total: number; quote: string; items: OrderLine[];
  nutrition?: { lines: (NutritionEstimate | null)[]; total?: NutritionEstimate } };
const cartEndpoint = `/api/shop/${STORE_SLUG}`;

export function Checkout({ store, products }: { store: Store; products: Product[] }) {
  const router = useRouter();
  const cart = useCart();
  const cartVersion = JSON.stringify(cart);
  const [editing, setEditing] = useState<number | null>(null);
  const [quoteState, setQuoteState] = useState<{ version: string; value: Quote }>();
  const [problem, setProblem] = useState("");
  const [lineError, setLineError] = useState<string>();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [check, setCheck] = useState(0);
  // A signed-in customer does not retype their name; typing before the reply arrives wins.
  useEffect(() => {
    api<{ account: { name: string } | null }>(`/api/shop/${STORE_SLUG}/account`)
      .then(({ account }) => { if (account) setName(value => value || account.name); }).catch(() => { /* Guests just type a name. */ });
  }, []);
  const [busy, setBusy] = useState(false);
  const savedRequest = useRef<{ data: string; id: string } | null>(null);
  const quote = quoteState?.version === cartVersion ? quoteState.value : null;

  useEffect(() => {
    if (cartVersion === "[]") return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      api<Quote>(`${cartEndpoint}/quote`, "POST", JSON.parse(cartVersion), controller.signal).then(value => {
        if (controller.signal.aborted) return;
        setQuoteState({ version: cartVersion, value });
        setLineError(undefined);
        setProblem(value.accepting ? "" : "Quán đang tạm dừng nhận đơn. Giỏ hàng của bạn vẫn được giữ.");
      }).catch(error => {
        if (controller.signal.aborted) return;
        setQuoteState(undefined);
        setProblem(errorMessage(error));
        setLineError(error instanceof ApiError ? (error.detail as { productId?: string } | undefined)?.productId : undefined);
      });
    }, 120);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [cartVersion, check]);

  const current = editing === null ? undefined : cart[editing];
  const selected = current && products.find(product => product.id === current.productId);
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote?.accepting || busy || !name.trim()) return;
    setProblem("");
    setBusy(true);
    const data = { items: cart, quote: quote.quote, customerName: name.trim(), note: note.trim() };
    const json = JSON.stringify(data);
    if (savedRequest.current?.data !== json) savedRequest.current = { data: json, id: crypto.randomUUID() };
    try {
      const order = await api<Order>(`${cartEndpoint}/orders`, "POST", { ...data, requestKey: savedRequest.current.id });
      saveLastOrder(order.id);
      setCart([]);
      router.push(`/track/${order.id}`);
    } catch (error) {
      setProblem(errorMessage(error));
      if (error instanceof ApiError) {
        const detail = error.detail as (Quote & { productId?: string }) | undefined;
        if (detail?.quote) setQuoteState({ version: cartVersion, value: detail });
        if (detail?.productId) { setQuoteState(undefined); setLineError(detail.productId); }
        if (error.status === 409 && !detail) setQuoteState(undefined);
        if (error.status === 401) setCheck(value => value + 1);
      }
    } finally { setBusy(false); }
  }

  return <><ShopHeader name={store.name} /><main className="shell interior">
    <div className="page-intro"><Link href={SHOP_PATH}>Thực đơn</Link><h1>Giỏ hàng</h1><p>Kiểm tra món và thông tin nhận đồ trước khi gửi đơn.</p></div>
    {!cart.length ? <Empty title="Giỏ hàng đang trống" text="Chọn một món từ thực đơn để bắt đầu."><Link className="button" href={SHOP_PATH}>Xem thực đơn</Link></Empty> :
      <form className="checkout-grid" onSubmit={submit}>
        <section className="panel checkout-items" aria-labelledby="your-items"><div className="section-head"><h2 id="your-items">Món đã chọn</h2><span>{count} ly</span></div>
          {cart.map((item, index) => {
            const product = products.find(row => row.id === item.productId);
            const price = quote?.items[index];
            const nutrition = quote?.nutrition?.lines[index];
            const labels = price?.labels ?? [
              ...product?.groups.map(group => (group.choices.find(choice => choice.code === item.options[group.code]) ?? defaultChoice(group)).label) ?? [],
              ...(item.toppings ?? []).map(code => `Thêm ${product?.toppings?.find(topping => topping.code === code)?.label ?? code}`),
            ];
            return <div className={`cart-line${lineError === item.productId ? " invalid-line" : ""}`} key={`${cartKey(item)}-${index}`}>
              {product && <DrinkImage product={product} small />}
              <div className="line-description"><strong>{item.quantity} × {product?.name || "Món không còn trong menu"}</strong>
                <small>{labels.join(" · ")}</small>{nutrition && <small>Mỗi phần {nutritionLabel(nutrition)}</small>}</div>
              <strong>{price && money(price.total)}</strong>
              <div className="line-actions">
                {product && product.stock > 0 && <button type="button" className="icon-button" aria-label={`Sửa ${product.name}`} onClick={() => setEditing(index)}><Pencil size={16} /></button>}
                <button type="button" className="icon-button" aria-label={`Bỏ ${product?.name || "món"} khỏi giỏ`} onClick={() => setCart(cart.filter((_, row) => index !== row))}><Trash2 size={17} /></button>
              </div>
            </div>;
          })}
          <Link href={SHOP_PATH} className="text-link">Chọn thêm món</Link>
        </section>
        <section className="panel checkout-details"><h2>Nhận tại quầy</h2><p className="metadata"><MapPin size={17} />{store.address}</p>
          <label>Tên nhận đồ<input autoComplete="name" required maxLength={60} value={name} onChange={event => setName(event.target.value)} placeholder="Ví dụ: Minh" /></label>
          <label>Ghi chú <small>(không bắt buộc)</small><textarea rows={2} maxLength={200} value={note} onChange={event => setNote(event.target.value)} placeholder="Ghi chú cho quán" /></label>
          <div className="cash-note"><Banknote size={21} /> Thanh toán tiền mặt khi nhận đồ</div>
          <div className="total-row"><strong>Tổng tiền</strong><strong>{quote ? money(quote.total) : "—"}</strong></div>
          {quote?.nutrition?.total && <p className="nutrition-note">Cả giỏ {nutritionLabel(quote.nutrition.total)}</p>}
          {problem && <div className="alert" role="alert">{problem}</div>}
          {(!quote || !quote.accepting) && <button type="button" className="button secondary block" onClick={() => setCheck(value => value + 1)}>Kiểm tra lại</button>}
          <button className="button block" type="submit" disabled={!quote?.accepting || busy}>{busy ? "Đang gửi…" : "Gửi đơn cho quán"}</button>
        </section>
      </form>}
    {selected && editing !== null && <DrinkOptions product={selected} item={current}
      max={Math.min(50, selected.stock) - cart.filter((item, index) => index !== editing && item.productId === selected.id).reduce((count, item) => count + item.quantity, 0)}
      onClose={() => setEditing(null)} onSave={item => {
        const next = cart.filter((_, index) => index !== editing);
        const duplicate = next.findIndex(row => cartKey(row) === cartKey(item));
        if (duplicate < 0) next.splice(editing, 0, item);
        else next[duplicate] = { ...next[duplicate], quantity: next[duplicate].quantity + item.quantity };
        setCart(next);
        setEditing(null);
      }} />}
  </main><StorefrontChat slug={store.slug} hasCart={false} /></>;
}
