import Link from "next/link";
import { CupSoda, PackageSearch } from "lucide-react";
import { money, SHOP_PATH, STATUSES, STORE_NAME, type OrderLine, type OrderStatus } from "@/lib/domain";

export function Brand({ name = STORE_NAME }: { name?: string }) {
  return <Link href={SHOP_PATH} className="brand"><span className="brand-mark"><CupSoda size={20} strokeWidth={2.25} /></span><span>{name}<small>ĐỒ UỐNG MANG ĐI</small></span></Link>;
}

export function Status({ value }: { value: OrderStatus }) {
  const status = STATUSES[value];
  return <span className={`status status-${status.color}`}>{status.label}</span>;
}

export function Empty({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return <div className="empty"><span className="empty-icon"><PackageSearch size={26} /></span><h2>{title}</h2><p>{text}</p>{children}</div>;
}

export function Lines({ items }: { items: OrderLine[] }) {
  return <ul className="order-lines">{items.map((line, index) => <li key={index}><div><strong>{line.quantity} × {line.name}</strong><small>{line.labels.join(" · ")}</small></div><strong>{money(line.total)}</strong></li>)}</ul>;
}
