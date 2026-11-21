import { OrderHistory } from "@/components/order-history";
import { localDate } from "@/lib/domain";
import { requirePageUser } from "@/server/page-user";

export const metadata = { title: "Lịch sử đơn" };
export default async function OrdersPage() {
  const user = await requirePageUser();
  return <OrderHistory today={localDate()} owner={user.role === "OWNER"} />;
}
