import { AgentChat } from "@/components/agent-chat";
import { requirePageUser } from "@/server/page-user";

export default async function AssistantPage() {
  const { role } = await requirePageUser();
  return <>
    <div className="page-intro seller-intro"><div><h1>Trợ lý cửa hàng</h1></div></div>
    <AgentChat endpoint="/api/assistant/chat" sellerRole={role} />
  </>;
}
