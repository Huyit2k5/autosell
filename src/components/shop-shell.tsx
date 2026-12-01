"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReceiptText, ShoppingBag } from "lucide-react";
import { api } from "@/lib/client";
import { SHOP_PATH, STATUSES, STORE_SLUG, type Order } from "@/lib/domain";
import { Brand } from "./common";
import { lastOrder, useCart } from "./cart-store";

// One bar for the newest order on this browser, so the customer can jump to tracking without a card per order.
function ActiveOrderBar() {
  const path = usePathname();
  const [order, setOrder] = useState<Pick<Order, "id" | "code" | "status">>();
  useEffect(() => {
    const id = lastOrder();
    if (!id || path.startsWith("/track")) { setOrder(undefined); return; }
    const controller = new AbortController();
    api<{ order: Order }>(`/api/shop/${STORE_SLUG}/orders/${encodeURIComponent(id)}`, "GET", undefined, controller.signal)
      .then(({ order }) => { if (!controller.signal.aborted) setOrder(order); })
      .catch(() => { /* The bar is optional; tracking still works from the nav. */ });
    return () => controller.abort();
  }, [path]);
  if (!order || order.status === "COMPLETED" || order.status === "CANCELLED") return null;
  return <Link href={`/track/${order.id}`} className="active-order-bar"><ReceiptText size={16} aria-hidden="true" />
    <span>Đơn <b>{order.code}</b> · {STATUSES[order.status].label}</span><strong>Theo dõi đơn</strong></Link>;
}

export function ShopHeader({ name }: { name?: string }) {
  const path = usePathname();
  const count = useCart().reduce((sum, row) => sum + row.quantity, 0);
  return <><ActiveOrderBar /><header className="site-header"><div className="shell header-inner">
    <Brand name={name} />
    <nav aria-label="Điều hướng cửa hàng" className="shop-nav">
      <Link href={SHOP_PATH} aria-current={path === SHOP_PATH ? "page" : undefined} className={path === SHOP_PATH ? "current" : ""}>Thực đơn</Link>
      <Link href="/track" className={path.startsWith("/track") ? "current" : ""}>Đơn của bạn</Link>
      <Link href="/account" className={path.startsWith("/account") ? "current" : ""}>Tài khoản</Link>
    </nav>
    <Link className="header-bag" href="/cart" aria-label={`Giỏ hàng, ${count} ly`}><ShoppingBag size={17} /><span>Giỏ hàng</span><b>{count}</b></Link>
  </div></header></>;
}

export function ShopFooter({ name }: { name?: string }) {
  return <footer className="site-footer"><div className="shell footer-inner"><Brand name={name} /><Link href="/login">Khu vực người bán</Link></div></footer>;
}
