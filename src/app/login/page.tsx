import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { pageUser } from "@/server/page-user";

export const metadata = { title: "Đăng nhập" };
export default async function LoginPage() {
  if (await pageUser()) redirect("/inbox");
  return <LoginForm />;
}
