import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { seller, SELLER_COOKIE } from "./auth";

export const pageUser = cache(async () => seller((await cookies()).get(SELLER_COOKIE)?.value));

export async function requirePageUser(owner = false) {
  const user = await pageUser();
  if (!user) redirect("/login");
  if (owner && user.role !== "OWNER") redirect("/inbox");
  return user;
}
