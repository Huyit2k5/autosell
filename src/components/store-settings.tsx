"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import type { StoreSettingsData } from "@/lib/domain";

export function StoreSettings({ initial }: { initial: StoreSettingsData }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setProblem("");
    try {
      setForm(await api<StoreSettingsData>("/api/store/settings", "PATCH", {
        ...form, deliveryPolicy: form.deliveryPolicy?.trim() || null, returnsPolicy: form.returnsPolicy?.trim() || null,
      }));
      setMessage("Đã lưu thông tin cửa hàng.");
      router.refresh();
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <>
    <div className="page-intro"><h1>Cài đặt quán</h1><p>Thông tin khách thấy và trạng thái nhận đơn mới.</p></div>
    <section className="panel settings-panel"><form className="stack" onSubmit={save}>
      <label>Tên cửa hàng<input value={form.name} minLength={2} maxLength={60} required onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <label>Địa chỉ nhận đồ<input value={form.address} minLength={2} maxLength={200} required onChange={event => setForm({ ...form, address: event.target.value })} /></label>
      <label>Giờ tham khảo<input value={form.hours} minLength={2} maxLength={60} required onChange={event => setForm({ ...form, hours: event.target.value })} /></label>
      <label>Chính sách giao hàng<textarea rows={3} maxLength={2000} value={form.deliveryPolicy ?? ""}
        onChange={event => setForm({ ...form, deliveryPolicy: event.target.value })} /></label>
      <label>Chính sách đổi trả<textarea rows={3} maxLength={2000} value={form.returnsPolicy ?? ""}
        onChange={event => setForm({ ...form, returnsPolicy: event.target.value })} /></label>
      <div className="setting-state"><label className="check-label"><input type="checkbox" checked={form.accepting}
        onChange={event => setForm({ ...form, accepting: event.target.checked })} /> Nhận đơn mới</label>
        <p>Quán vẫn xử lý các đơn đang chờ khi tạm dừng nhận đơn mới.</p></div>
      {problem && <p className="alert" role="alert">{problem}</p>}
      {message && <p className="success" role="status">{message}</p>}
      <button className="button" disabled={busy}>{busy ? "Đang lưu…" : "Lưu cài đặt"}</button>
    </form></section>
  </>;
}
