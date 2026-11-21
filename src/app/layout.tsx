import type { Metadata } from "next";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/fraunces/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Quán Hà | Menu đồ uống", template: "%s · Quán Hà" },
  description: "Chọn đồ uống, đặt trước và nhận tại quầy Quán Hà.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi" data-scroll-behavior="smooth"><body>{children}</body></html>;
}
