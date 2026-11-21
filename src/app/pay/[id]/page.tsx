import { notFound } from "next/navigation";
import { MockPayment } from "@/components/mock-payment";
import { uuid } from "@/server/validation";

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const id = uuid.safeParse((await params).id);
  if (!id.success) notFound();
  return <MockPayment id={id.data} />;
}
