"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { StoreIcon } from "lucide-react";
import { Brand } from "./common";
import { api, errorMessage } from "@/lib/client";
import { SHOP_PATH } from "@/lib/domain";

export function LoginForm() {
  const router = useRouter();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setProblem("");
    setBusy(true);
    try {
      await api("/api/auth/login", "POST", { email: data.get("email"), password: data.get("password") });
      router.replace("/inbox");
      router.refresh();
    } catch (error) { setProblem(errorMessage(error)); setBusy(false); }
  }
  return <main className="login-wrap"><div className="login-brand"><Brand /></div><section className="panel login-panel">
    <span className="empty-icon"><StoreIcon size={25} /></span><h1>Đăng nhập</h1><p>Khu vực vận hành dành cho người bán.</p>
    <form className="stack" onSubmit={signIn}>
      <label>Email<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
      <label>Mật khẩu<input type="password" name="password" autoComplete="current-password" required maxLength={200} /></label>
      {problem && <div className="alert" role="alert">{problem}</div>}
      <button className="button block" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
    </form>
    <Link href={SHOP_PATH} className="text-link">Về thực đơn</Link>
  </section></main>;
}
