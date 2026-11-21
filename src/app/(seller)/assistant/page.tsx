import { AgentChat } from "@/components/agent-chat";

export default function AssistantPage() {
  return <>
    <div className="page-intro seller-intro"><div><h1>Trợ lý cửa hàng</h1></div></div>
    <AgentChat endpoint="/api/assistant/chat" seller />
  </>;
}
