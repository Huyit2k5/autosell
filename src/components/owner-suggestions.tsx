"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Lightbulb } from "lucide-react";
import { api, errorMessage } from "@/lib/client";

type Suggestion = { id: string; kind: "RESTOCK" | "SLOW" | "STUCK"; title: string; detail: string; productId?: string; quantity?: number };

export function OwnerSuggestions() {
  const [items, setItems] = useState<Suggestion[]>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");
  // One key per suggestion, so retrying a failed tap can never add the stock twice.
  const keys = useRef<Record<string, string>>({});

  const load = useCallback((signal?: AbortSignal) => api<Suggestion[]>("/api/suggestions", "GET", undefined, signal).then(setItems)
    .catch(error => { if (!signal?.aborted) setProblem(errorMessage(error)); }), []);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function restock(item: Suggestion) {
    setProblem("");
    setBusy(item.id);
    try {
      keys.current[item.id] ??= crypto.randomUUID();
      await api(`/api/products/${item.productId}/stock-adjustments`, "POST",
        { delta: item.quantity, reason: "Nhập thêm theo gợi ý", requestKey: keys.current[item.id] });
      delete keys.current[item.id];
      await load();
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(""); }
  }

  return <section className="panel suggestions" aria-label="Gợi ý cho chủ quán">
    <h2><Lightbulb size={17} aria-hidden="true" /> Gợi ý cho chủ quán</h2>
    {problem && <p className="alert" role="alert">{problem}</p>}
    {!items ? !problem && <p role="status">Đang kiểm tra kho và đơn…</p>
      : !items.length ? <p>Chưa có gợi ý nào, kho và đơn hàng đang ổn.</p>
      : <ul>{items.map(item => <li key={item.id}>
        <div><strong>{item.title}</strong><span>{item.detail}</span></div>
        {item.kind === "RESTOCK" && <button className="button secondary" type="button" disabled={busy === item.id} onClick={() => restock(item)}>
          {busy === item.id ? "Đang nhập…" : `Nhập thêm ${item.quantity} ly`}</button>}
      </li>)}</ul>}
  </section>;
}
