"use client";
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { api, errorMessage } from "@/lib/client";

type Brief = { day: string; summary: string };

// The brief is built on first open each day, so this one request is also what triggers it.
export function DailyBrief() {
  const [brief, setBrief] = useState<Brief>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api<Brief>("/api/brief", "GET", undefined, controller.signal).then(setBrief)
      .catch(error => { if (!controller.signal.aborted) setProblem(errorMessage(error)); });
    return () => controller.abort();
  }, []);
  return <section className="panel daily-brief" aria-label="Bản tin hôm nay">
    <h2><Sparkles size={17} aria-hidden="true" /> Bản tin hôm nay</h2>
    {brief ? <p className="brief-text">{brief.summary}</p> : <p role="status">{problem || "Đang tổng hợp số liệu…"}</p>}
  </section>;
}
