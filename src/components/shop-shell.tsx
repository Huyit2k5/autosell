"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { SHOP_PATH } from "@/lib/domain";
import { Brand } from "./common";
import { useCart } from "./cart-store";

export function ShopHeader({ name }: { name?: string }) {
  const path = usePathname();
  const count = useCart().reduce((sum, row) => sum + row.quantity, 0);
  return <header className="site-header"><div className="shell header-inner">
    <Brand name={name} />
    <nav aria-label="Điều hướng cửa hàng" className="shop-nav">
      <Link href={SHOP_PATH} aria-current={path === SHOP_PATH ? "page" : undefined} className={path === SHOP_PATH ? "current" : ""}>Thực đơn</Link>
      <Link href="/track" className={path.startsWith("/track") ? "current" : ""}>Đơn của bạn</Link>
    </nav>
    <Link className="header-bag" href="/cart" aria-label={`Giỏ hàng, ${count} ly`}><ShoppingBag size={17} /><span>Giỏ hàng</span><b>{count}</b></Link>
  </div></header>;
}

export function ShopFooter({ name }: { name?: string }) {
  return <footer className="site-footer"><div className="shell footer-inner"><Brand name={name} /><Link href="/login">Khu vực người bán</Link></div></footer>;
}
