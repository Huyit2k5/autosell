"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bot, ClipboardList, History, LogOut, Package, Settings2 } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { type Seller, type Store } from "@/lib/domain";
import { Brand } from "./common";

const links = [
  { href: "/assistant", label: "Trợ lý", icon: Bot },
  { href: "/inbox", label: "Hộp đơn", icon: ClipboardList },
  { href: "/orders", label: "Lịch sử đơn", icon: History },
  { href: "/products", label: "Sản phẩm", icon: Package },
  { href: "/settings/store", label: "Cài đặt quán", icon: Settings2 },
];

export function SellerShell({ user, store, children }: { user: Seller; store: Store; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    try { await api("/api/auth/logout", "POST", {}); router.replace("/login"); router.refresh(); }
    catch (error) { setProblem(errorMessage(error)); setBusy(false); }
  }
  return <div className="seller-shell">
    <header className="site-header"><div className="shell header-inner seller-header">
      <Brand name={store.name} />
      <span className="seller-title">Vận hành cửa hàng</span>
      <div className="seller-account"><span><strong>{user.name}</strong><small>{store.name}</small></span>
        <button className="icon-button" type="button" aria-label="Đăng xuất" disabled={busy} onClick={signOut}><LogOut size={19} /></button>
      </div>
    </div></header>
    <div className="shell seller-grid">
      <nav className="seller-nav" aria-label="Vận hành cửa hàng">
        {links.filter(link => link.href !== "/settings/store" || user.role === "OWNER").map(({ href, label, icon: Icon }) =>
          <Link className={path.startsWith(href) ? "current" : ""} aria-current={path.startsWith(href) ? "page" : undefined} key={href} href={href}><Icon size={19} />{label}</Link>)}
      </nav>
      <main className="seller-main">{problem && <div className="alert" role="alert">{problem}</div>}{children}</main>
    </div>
  </div>;
}
