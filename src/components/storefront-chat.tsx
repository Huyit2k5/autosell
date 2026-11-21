"use client";

import { ChevronDown, MessageCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AgentChat } from "./agent-chat";

const chatHash = "#shop-chat";

export function StorefrontChat({ slug, hasCart }: { slug: string; hasCart: boolean }) {
  const [panel, setPanel] = useState<"unopened" | "open" | "closed">("unopened");
  const toggleButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const open = panel === "open";

  useEffect(() => {
    function openFromLink() {
      if (window.location.hash === chatHash) setPanel("open");
    }
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    return () => window.removeEventListener("hashchange", openFromLink);
  }, []);

  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true });
  }, [open]);

  function close() {
    setPanel("closed");
    const { pathname, search, hash } = window.location;
    if (hash === chatHash) window.history.replaceState(window.history.state, "", pathname + search);
    toggleButton.current?.focus({ preventScroll: true });
  }

  return <div className={`storefront-chat${hasCart ? " above-cart" : ""}`} onKeyDown={event => {
    if (open && event.key === "Escape") { event.preventDefault(); close(); }
  }}>
    <button ref={toggleButton} type="button" className="storefront-chat-toggle" aria-controls="shop-chat" aria-expanded={open}
      aria-label={open ? "Thu gọn trợ lý" : "Mở trợ lý TwoChickens"} onClick={() => {
        if (open) close();
        else {
          window.history.replaceState(window.history.state, "", chatHash);
          setPanel("open");
        }
      }}>
      {open ? <ChevronDown aria-hidden="true" size={25} /> : <MessageCircle aria-hidden="true" size={25} />}
    </button>
    <div id="shop-chat" className="storefront-chat-popover" hidden={!open}>
      <button ref={closeButton} type="button" className="icon-button storefront-chat-close" aria-label="Đóng chat" onClick={close}>
        <X aria-hidden="true" size={18} />
      </button>
      {panel !== "unopened" && <AgentChat endpoint={`/api/shop/${encodeURIComponent(slug)}/chat`} visible={open} />}
    </div>
  </div>;
}
