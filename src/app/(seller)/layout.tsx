import { SellerShell } from "@/components/seller-shell";
import { storeForSeller } from "@/server/catalog";
import { requirePageUser } from "@/server/page-user";

export const dynamic = "force-dynamic";

export default async function SellerLayout({ children }: { children: React.ReactNode }) {
  const { storeId, ...user } = await requirePageUser();
  return <SellerShell user={user} store={await storeForSeller(storeId)}>{children}</SellerShell>;
}
