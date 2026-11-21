import { notFound } from "next/navigation";
import { Menu } from "@/components/menu";
import { catalog, publicStore, storeBySlug } from "@/server/catalog";
import { AppError } from "@/server/errors";

export const dynamic = "force-dynamic";

export default async function Shop({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const store = await storeBySlug(slug);
    return <Menu store={publicStore(store)} products={await catalog(store.id)} />;
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}
