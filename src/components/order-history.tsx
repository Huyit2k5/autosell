"use client";
import { useEffect, useState } from "react";
import { Banknote, CheckCircle2 } from "lucide-react";
import { api, errorMessage } from "@/lib/client";
import { money, STATUSES, time, type Order } from "@/lib/domain";
import { Empty, Status } from "./common";
import { OrderDetail } from "./inbox";

type Report = { count: number; revenue: number; date: string };
const sellerStatuses = Object.entries(STATUSES).filter(([key]) => key !== "CUSTOMER_DRAFT");

export function OrderHistory({ today, owner }: { today: string; owner: boolean }) {
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState("");
  const [code, setCode] = useState("");
  const [orders, setOrders] = useState<Order[]>();
  const [report, setReport] = useState<Report>();
  const [selected, setSelected] = useState<Order>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ date, status, code });
    const timer = setTimeout(() => {
      const summary = owner ? api<Report>(`/api/reports/daily?date=${date || today}`, "GET", undefined, controller.signal) : Promise.resolve(undefined);
      Promise.all([api<Order[]>(`/api/orders?${query}`, "GET", undefined, controller.signal), summary]).then(([list, totals]) => {
        if (!controller.signal.aborted) { setOrders(list); setReport(totals); setSelected(undefined); setProblem(""); }
      }).catch(error => { if (!controller.signal.aborted) setProblem(errorMessage(error)); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [date, status, code, owner, today]);
  return <>
    <div className="page-intro"><h1>Lịch sử đơn</h1><p>Tra cứu đơn và đối soát theo ngày.</p></div>
    {report && <div className="report-cards" aria-label={`Tiền đã thu ngày ${report.date}`}>
      <div className="panel"><span className="pickup-icon"><Banknote size={20} /></span><div><span>Đã thu ngày {report.date.split("-").reverse().join("/")}</span><strong>{money(report.revenue)}</strong></div></div>
      <div className="panel"><span className="pickup-icon"><CheckCircle2 size={20} /></span><div><span>Đơn đã thu và giao</span><strong>{report.count}</strong></div></div>
    </div>}
    <section className="panel history-panel">
      <div className="filter-grid">
        <label>Ngày tạo đơn<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
        <label>Trạng thái<select value={status} onChange={event => setStatus(event.target.value)}><option value="">Tất cả</option>
          {sellerStatuses.map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
        <label>Mã nhận<input placeholder="QH-…" value={code} maxLength={20} onChange={event => setCode(event.target.value)} /></label>
      </div>
      {problem && <div className="alert" role="alert">{problem}</div>}
      {!orders ? !problem && <p role="status">Đang tải lịch sử…</p> : orders.length ? <div className="table-scroll"><table>
        <thead><tr><th scope="col">Đơn</th><th scope="col">Khách</th><th scope="col">Trạng thái</th><th scope="col">Tổng</th></tr></thead>
        <tbody>{orders.map(order => <tr key={order.id}><td><button type="button" className="text-link" onClick={() => setSelected(order)}>{order.code}</button><small>{time(order.createdAt)}</small></td>
          <td>{order.customerName}</td><td><Status value={order.status} /></td><td>{money(order.total)}</td></tr>)}</tbody>
      </table></div> : <Empty title="Không tìm thấy đơn" text="Thử ngày, mã nhận hoặc trạng thái khác." />}
    </section>
    {selected && <section className="panel history-detail" aria-label="Chi tiết đơn đã chọn"><OrderDetail order={selected} /></section>}
  </>;
}
