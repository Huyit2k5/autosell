import { Products } from "@/components/products";
import { catalog } from "@/server/catalog";
import { requirePageUser } from "@/server/page-user";

export const metadata = { title: "Sản phẩm" };
export default async function ProductsPage() {
  const user = await requirePageUser();
  return <Products initial={await catalog(user.storeId, { includeHidden: true })} owner={user.role === "OWNER"} />;
}
