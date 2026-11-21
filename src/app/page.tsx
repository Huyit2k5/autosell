import { redirect } from "next/navigation";
import { SHOP_PATH } from "@/lib/domain";

export default function Home() { redirect(SHOP_PATH); }
