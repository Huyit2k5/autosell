"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { api, errorMessage } from "@/lib/client";
import { SHOP_PATH, STORE_SLUG } from "@/lib/domain";
import { ShopHeader } from "./shop-shell";
import { UsualButton, type Usual } from "./usuals";

type Note = { id: string; note: string };
type AccountState = { account: { name: string; email: string } | null; usuals: Usual[]; notes: Note[] };
const endpoint = `/api/shop/${STORE_SLUG}/account`;

export function Account() {
  const [state, setState] = useState<AccountState>();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<AccountState>(endpoint).then(setState).catch(error => setProblem(errorMessage(error))), []);
  useEffect(() => { void load(); }, [load]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setProblem("");
    setBusy(true);
    try {
      await api(`${endpoint}/${mode}`, "POST", mode === "register"
        ? { name: data.get("name"), email: data.get("email"), password: data.get("password") }
        : { email: data.get("email"), password: data.get("password") });
      await load();
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function forget(noteId: string) {
    setProblem("");
    try { await api(`${endpoint}/forget`, "POST", { noteId }); await load(); }
    catch (error) { setProblem(errorMessage(error)); }
  }
  async function signOut() {
    setBusy(true);
    try { await api(`${endpoint}/logout`, "POST", {}); await load(); }
    catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <><ShopHeader /><main className="shell interior"><section className="panel login-panel account-panel">
    <span className="empty-icon"><UserRound size={25} /></span>
    {!state ? <p role="status">{problem || "Đang tải tài khoản…"}</p> : state.account ? <>
      <h1>Xin chào, {state.account.name}</h1>
      <p>{state.account.email}</p>
      <h2>Món bạn hay gọi</h2>
      {state.usuals.length ? <ol className="account-usuals">{state.usuals.map(usual => <li key={usual.productId}>
        <strong>{usual.name}</strong><span>{usual.labels.join(" · ")}</span><small>{usual.times} ly</small><UsualButton usual={usual} />
      </li>)}</ol> : <p>Sau đơn đầu tiên, trợ lý sẽ nhớ món và tùy chọn bạn hay chọn để gợi ý “như thường lệ”.</p>}
      <h2>Trợ lý đang nhớ</h2>
      {state.notes.length ? <ul className="account-usuals">{state.notes.map(item => <li key={item.id}>
        <span>{item.note}</span><button type="button" className="text-link" onClick={() => forget(item.id)}>Xóa</button>
      </li>)}</ul> : <p>Khi bạn dặn trợ lý, ví dụ “nhớ giúp em là em không uống đồ có sữa”, điều đó sẽ hiện ở đây và bạn có thể xóa bất cứ lúc nào.</p>}
      {problem && <div className="alert" role="alert">{problem}</div>}
      <div className="account-actions">
        <Link className="button" href={SHOP_PATH}>Xem thực đơn</Link>
        <button className="button secondary" type="button" onClick={signOut} disabled={busy}><LogOut size={16} /> Đăng xuất</button>
      </div>
    </> : <>
      <h1>{mode === "login" ? "Đăng nhập" : "Đăng ký"}</h1>
      <p>Có tài khoản, trợ lý nhớ món và tùy chọn bạn hay gọi.</p>
      <form className="stack" onSubmit={submit} key={mode}>
        {mode === "register" && <label>Tên của bạn<input name="name" autoComplete="name" required maxLength={60} /></label>}
        <label>Email<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
        <label>Mật khẩu{mode === "register" && <small> (tối thiểu 8 ký tự)</small>}<input type="password" name="password" required maxLength={200}
          minLength={mode === "register" ? 8 : undefined} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
        {problem && <div className="alert" role="alert">{problem}</div>}
        <button className="button block" disabled={busy}>{busy ? "Đang xử lý…" : mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}</button>
      </form>
      <button type="button" className="text-link" onClick={() => { setMode(mode === "login" ? "register" : "login"); setProblem(""); }}>
        {mode === "login" ? "Chưa có tài khoản? Đăng ký" : "Đã có tài khoản? Đăng nhập"}</button>
    </>}
  </section></main></>;
}
