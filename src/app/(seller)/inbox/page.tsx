import { DailyBrief } from "@/components/daily-brief";
import { Inbox } from "@/components/inbox";
import { OwnerSuggestions } from "@/components/owner-suggestions";
import { queue } from "@/server/orders";
import { requirePageUser } from "@/server/page-user";

export const metadata = { title: "Hộp đơn" };
export default async function InboxPage() {
  const user = await requirePageUser();
  return <>{user.role === "OWNER" && <><DailyBrief /><OwnerSuggestions /></>}<Inbox initial={await queue(user.storeId)} /></>;
}
