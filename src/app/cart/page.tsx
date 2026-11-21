import { Checkout } from "@/components/checkout";
import { STORE_SLUG } from "@/lib/domain";
import { catalog, publicStore, storeBySlug } from "@/server/catalog";

export const dynamic = "force-dynamic";
export const metadata = { title: "Giỏ hàng" };

export default async function CartPage() {
  const store = await storeBySlug(STORE_SLUG);
  return <Checkout store={publicStore(store)} products={await catalog(store.id)} />;
}
