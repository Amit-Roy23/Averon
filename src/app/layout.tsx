import type { Metadata, Viewport } from "next";
import { Inter, Cormorant_Garamond } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cormorant", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Averon · Billing & Inventory", template: "%s · Averon" },
  description: "Averon Sarees & Ethnic Wear — Billing, Inventory & Multi-outlet Management",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#5c0f1d", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${cormorant.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
