"use client";
import { useEffect, useState } from "react";
import { Repeat } from "lucide-react";
import { api } from "@/lib/client";
import { STORE_SLUG, type CartItem } from "@/lib/domain";
import { addToCart } from "./cart-store";

export type Usual = { productId: string; name: string; times: number; labels: string[]; item: CartItem };

export function UsualButton({ usual }: { usual: Usual }) {
  const [added, setAdded] = useState(false);
  return <button type="button" className="button secondary" onClick={() => { addToCart(usual.item); setAdded(true); }}>
    <Repeat size={15} aria-hidden="true" /> {added ? "Đã thêm vào giỏ" : "Thêm vào giỏ"}</button>;
}

// One tap puts a past favourite, with its usual options, into the cart; the cart page still reprices and the customer still sends the order.
export function UsualStrip() {
  const [usuals, setUsuals] = useState<Usual[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    api<{ account: unknown; usuals: Usual[] }>(`/api/shop/${STORE_SLUG}/account`, "GET", undefined, controller.signal)
      .then(result => { if (result.account) setUsuals(result.usuals); }).catch(() => { /* Guests and offline simply see no strip. */ });
    return () => controller.abort();
  }, []);
  if (!usuals.length) return null;
  return <section className="panel usual-strip" aria-label="Như thường lệ">
    <h2>Như thường lệ</h2>
    <ul>{usuals.map(usual => <li key={usual.productId}>
      <span><strong>{usual.name}</strong> <small>{usual.labels.join(" · ")}</small></span><UsualButton usual={usual} />
    </li>)}</ul>
  </section>;
}
