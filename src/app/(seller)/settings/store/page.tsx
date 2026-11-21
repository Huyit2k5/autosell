import { StoreSettings } from "@/components/store-settings";
import { storeForSeller } from "@/server/catalog";
import { requirePageUser } from "@/server/page-user";

export const metadata = { title: "Cài đặt quán" };
export default async function SettingsPage() {
  const user = await requirePageUser(true);
  return <StoreSettings initial={await storeForSeller(user.storeId)} />;
}
