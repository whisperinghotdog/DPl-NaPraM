import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "DPl NaPraM – Dienstplanung",
  description: "Dienstplanung mit Smart-Parser, Regel-Engine und Mitarbeiter-App",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "DPl NaPraM", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0f766e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
