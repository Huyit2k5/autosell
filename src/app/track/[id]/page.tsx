import { notFound } from "next/navigation";
import { Tracking } from "@/components/tracking";
import { uuid } from "@/server/validation";

export const metadata = { title: "Theo dõi đơn hàng" };
export default async function TrackDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  return <Tracking id={id} />;
}
