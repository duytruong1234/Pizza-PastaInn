import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pizza Genie — Thực đơn Pizza & Mì Ý chuẩn vị",
  description: "Đặt bánh Pizza nướng củi, Mì Ý, Gratin và Combo giao nhanh tận nơi tại Pizza Genie.",
};

import { UIProvider } from "@/components/UIProvider";
import QuickDock from "@/components/QuickDock";
import SiteBackground from "@/components/SiteBackground";
import ModalScrollLock from "@/components/ModalScrollLock";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className="dark h-full antialiased"
    >
      <body className="min-h-full flex flex-col font-sans overflow-x-hidden">
        <UIProvider>
          <ModalScrollLock />
          <SiteBackground />
          {children}
          <QuickDock />
        </UIProvider>
      </body>
    </html>
  );
}
