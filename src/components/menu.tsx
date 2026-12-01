"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CakeSlice, Clock3, Coffee, CupSoda, GlassWater, Leaf, MapPin, Minus, Plus, Search, ShoppingBag, X } from "lucide-react";
import { CATEGORIES, defaultChoice, GROUP_LABELS, MAX_TOPPINGS, money, type CartItem, type Options, type Product, type Store } from "@/lib/domain";
import { estimateNutrition, nutritionLabel } from "@/lib/nutrition";
import { searchProducts } from "@/lib/product-search";
import { addToCart, useCart } from "./cart-store";
import { Empty } from "./common";
import { ShopFooter, ShopHeader } from "./shop-shell";
import { StorefrontChat } from "./storefront-chat";
import { UsualStrip } from "./usuals";

const categories = [CupSoda, GlassWater, Coffee, Leaf, GlassWater, CakeSlice];

export function DrinkImage({ product, small = false }: { product: Product; small?: boolean }) {
  return <div className={`drink-image${small ? " small-image" : ""}`}>
    {product.image ? <img src={product.image} alt={product.name} loading="lazy" /> : <CupSoda size={small ? 20 : 44} aria-hidden="true" />}
  </div>;
}

export function DrinkOptions({ product, item, max, onClose, onSave }: {
  product: Product; item?: CartItem; max: number; onClose: () => void; onSave: (item: CartItem) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<Options>(() => Object.fromEntries(product.groups.map(group => [
    group.code, group.choices.find(choice => choice.code === item?.options[group.code])?.code ?? defaultChoice(group).code,
  ])));
  const maxToppings = product.maxToppings ?? MAX_TOPPINGS;
  const [toppings, setToppings] = useState(() => (item?.toppings ?? []).filter(code =>
    product.toppings?.some(topping => topping.code === code && topping.available)).slice(0, maxToppings));
  const [quantity, setQuantity] = useState(Math.max(1, Math.min(max, item?.quantity ?? 1)));
  useEffect(() => { dialog.current?.showModal(); }, []);
  const optionExtras = product.groups.reduce((total, group) => total + (group.choices.find(choice => choice.code === options[group.code])?.extra ?? 0), 0);
  const toppingExtras = (product.toppings ?? []).reduce((total, topping) => total + (toppings.includes(topping.code) ? topping.extra : 0), 0);
  const nutrition = estimateNutrition(product, options, toppings);
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="drink-title" className="drink-dialog">
    <button type="button" className="icon-button dialog-close" aria-label="Đóng" onClick={onClose}><X size={20} /></button>
    <div className="drink-dialog-top"><DrinkImage product={product} small /><div><h2 id="drink-title">{product.name}</h2><p>{product.description}</p></div></div>
    {product.ingredients && <p className="drink-included">Thành phần {product.ingredients}</p>}
    {Boolean(product.includedToppings?.length) && <p className="drink-included">Có sẵn {product.includedToppings?.join(", ")}</p>}
    {product.groups.map(group => <fieldset className="choice-group" key={group.code}><legend>{GROUP_LABELS[group.code]}</legend>
      <div className="choices">{group.choices.map(choice => <label key={choice.code} className={options[group.code] === choice.code ? "chosen" : ""}>
        <input name={group.code} type="radio" checked={options[group.code] === choice.code} onChange={() => setOptions({ ...options, [group.code]: choice.code })} />
        {choice.label}{choice.extra ? <small>+{money(choice.extra)}</small> : null}
      </label>)}</div>
    </fieldset>)}
    {maxToppings > 0 && Boolean(product.toppings?.length) && <fieldset className="choice-group">
      <legend>Thêm topping · tối đa {maxToppings} loại mỗi ly</legend>
      <div className="choices">{product.toppings?.map(topping => {
        const selected = toppings.includes(topping.code);
        return <label key={topping.code} className={selected ? "chosen" : ""}>
          <input type="checkbox" checked={selected} disabled={!topping.available || (!selected && toppings.length >= maxToppings)}
            onChange={event => setToppings(event.target.checked ? [...toppings, topping.code] : toppings.filter(code => code !== topping.code))} />
          {topping.label}<small>{topping.available ? `+${money(topping.extra)}` : "Hết hàng"}</small>
        </label>;
      })}</div>
    </fieldset>}
    {product.nutrition && <p className="nutrition-note" aria-live="polite">
      {nutrition ? `Mỗi phần ${nutritionLabel(nutrition)}` : "Chưa có số liệu calo cho tùy chọn này."}
    </p>}
    <div className="dialog-actions"><div className="stepper">
      <button type="button" aria-label="Giảm số lượng" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)}><Minus size={16} /></button>
      <span>{quantity}</span>
      <button type="button" aria-label="Tăng số lượng" disabled={quantity >= max} onClick={() => setQuantity(quantity + 1)}><Plus size={16} /></button>
    </div><button className="button" type="button" disabled={max < 1} onClick={() => onSave({ productId: product.id, options, quantity, ...(toppings.length ? { toppings } : {}) })}>
      {item ? "Cập nhật" : "Thêm vào giỏ"} · {money((product.price + optionExtras + toppingExtras) * quantity)}
    </button></div>
  </dialog>;
}

export function Menu({ store, products }: { store: Store; products: Product[] }) {
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [maxKcal, setMaxKcal] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [notice, setNotice] = useState("");
  const cart = useCart();
  const groups = ["", ...CATEGORIES.filter(group => products.some(row => row.category === group))];
  const matches = searchProducts(products, query, products.length).products.filter(item => {
    if (!maxKcal) return true;
    const nutrition = estimateNutrition(item);
    return nutrition !== undefined && nutrition.kcal <= Number(maxKcal);
  });
  const shown = query.trim() ? matches.filter(item => !category || item.category === category) :
    CATEGORIES.flatMap(group => matches.filter(item => item.category === group && (!category || group === category)));
  const total = cart.reduce((sum, row) => sum + row.quantity, 0);
  const stockInCart = (item: Product) => cart.filter(row => row.productId === item.id).reduce((sum, row) => sum + row.quantity, 0);
  const estimate = cart.reduce((sum, row) => {
    const item = products.find(product => product.id === row.productId);
    if (!item) return sum;
    const options = item.groups.reduce((extra, group) => extra + (group.choices.find(c => c.code === row.options[group.code]) ?? defaultChoice(group)).extra, 0);
    const toppings = (item.toppings ?? []).reduce((extra, topping) => extra + (row.toppings?.includes(topping.code) ? topping.extra : 0), 0);
    return sum + (item.price + options + toppings) * row.quantity;
  }, 0);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timeout);
  }, [notice]);
  return <>
    <ShopHeader name={store.name} />
    <main className={`shell shop-main${total ? " has-bag" : ""}`}>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-photo"><img src="/drinks/hero.webp" alt="Trà đào đá và matcha latte" fetchPriority="high" /></div>
        <div className="hero-content">
          <span className={`shop-state${store.accepting ? "" : " paused"}`}><span />{store.accepting ? "Đang nhận đơn" : "Tạm dừng nhận đơn"}</span>
          <h1 id="hero-title">Đặt đồ uống<br />tại {store.name}</h1>
          <p>Chọn món yêu thích, đặt trước và nhận tại quầy.</p>
          <a className="button" href="#menu">Xem thực đơn</a>
        </div>
      </section>
      <UsualStrip />
      <aside className="pickup-strip" aria-label="Thông tin nhận đồ">
        <div><span className="pickup-icon"><MapPin size={20} /></span><span><strong>Nhận tại quầy</strong><small>{store.address}</small></span></div>
        <div><span className="pickup-icon"><Clock3 size={20} /></span><span><strong>Giờ tham khảo</strong><small>{store.hours}</small></span></div>
      </aside>
      <section id="menu" aria-labelledby="menu-title">
        <div className="menu-heading"><div><h2 id="menu-title">Thực đơn</h2><p>{shown.length} món</p></div>
          <div className="menu-filters">
            <label className="search"><Search size={19} /><input type="search" placeholder="Tìm món…" value={query} onChange={event => setQuery(event.target.value)} aria-label="Tìm món" /></label>
            {products.some(item => estimateNutrition(item)) && <label className="search calorie-filter">
              <input type="number" min={0} max={20000} placeholder="Kcal tối đa" value={maxKcal} onChange={event => setMaxKcal(event.target.value)}
                aria-label="Kcal tối đa mỗi phần mặc định" title="Theo khẩu phần mặc định" />
            </label>}
          </div>
        </div>
        <div className="category-row" aria-label="Nhóm món">{groups.map(group => {
          const Icon = group ? categories[CATEGORIES.findIndex(item => item === group)] : null;
          return <button key={group} type="button" className={category === group ? "selected" : ""} aria-pressed={category === group}
            onClick={() => setCategory(group)}>{Icon && <Icon size={16} />}{group || "Tất cả"}</button>;
        })}</div>
        {shown.length ? <div className="product-grid">{shown.map(item => {
          const soldOut = item.stock < 1;
          const nutrition = estimateNutrition(item);
          return <article className="product-card" key={item.id}>
            <div className="card-photo"><DrinkImage product={item} />{soldOut && <span className="status status-red stock-label">Hết hàng</span>}</div>
            <div className="card-body"><span className="product-category">{item.category}</span><h3>{item.name}</h3><p>{item.description}</p>
              {nutrition && <small className="nutrition-note">{nutritionLabel(nutrition)} · mặc định</small>}
              <div className="card-buy"><strong>{money(item.price)}</strong><button type="button" className="add-button"
                aria-label={`Chọn ${item.name}`} disabled={soldOut || !store.accepting || stockInCart(item) >= Math.min(50, item.stock)}
                onClick={() => { setNotice(""); setProduct(item); }}><Plus size={20} /></button></div>
            </div>
          </article>;
        })}</div> : <Empty title="Không tìm thấy món" text={maxKcal ? "Thử điều chỉnh mức kcal hoặc nhóm món." : "Thử từ khóa khác hoặc chọn một nhóm món khác."} />}
      </section>
    </main>
    <ShopFooter name={store.name} />
    {total > 0 && <div className="floating-cart"><Link href="/cart" className="button"><ShoppingBag size={18} /><span>Xem giỏ · {total} ly</span><strong>{money(estimate)}</strong></Link></div>}
    <StorefrontChat slug={store.slug} hasCart={total > 0} />
    {notice && <div role="status" className="toast">{notice}</div>}
    {product && <DrinkOptions product={product} max={Math.min(50, product.stock) - stockInCart(product)} onClose={() => setProduct(null)}
      onSave={item => { addToCart(item); setProduct(null); setNotice(`Đã thêm ${product.name} vào giỏ.`); }} />}
  </>;
}
