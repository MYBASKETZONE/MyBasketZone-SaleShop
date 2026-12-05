import { Inter, Montserrat, Unbounded } from "next/font/google";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "@/styles/torn-tokens-composants.css";
import "./client.css";

import { CartCountProvider } from "./_components/cart-count";
import { Footer } from "./_components/footer";
import { PaperFilters } from "./_components/filters-defs";
import { Header } from "./_components/header";

// Polices de la maquette « Torn » : Unbounded (titres, prix), Montserrat (labels), Inter (texte).
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-inter", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-montserrat", display: "swap" });
const unbounded = Unbounded({ subsets: ["latin"], weight: ["500", "700", "800", "900"], variable: "--font-unbounded", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Mybasketzone — sneakers au Bénin", template: "%s — Mybasketzone" },
  description: "Réservez votre paire de sneakers en 30 secondes, payez sur WhatsApp. Stock exact, pointure par pointure.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#243734" };

export default function ClientLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`mbz ${inter.variable} ${montserrat.variable} ${unbounded.variable}`}>
      <PaperFilters />
      <CartCountProvider>
        <Header />
        <main>{children}</main>
      </CartCountProvider>
      <Footer />
    </div>
  );
}
