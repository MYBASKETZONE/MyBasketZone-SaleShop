import { Inter, Montserrat, Unbounded } from "next/font/google";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "@/styles/atelier-tokens-composants.css";
import "./shell.css";
import { ServiceWorkerRegister } from "./_components/sw-register";

// Polices de la maquette ATELIER, auto-hébergées par next/font (variables utilisées dans shell.css).
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], weight: ["300", "400"], variable: "--font-montserrat", display: "swap" });
const unbounded = Unbounded({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-unbounded", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Mybasketzone équipe", template: "%s — Mybasketzone équipe" },
  robots: { index: false, follow: false },
  // Installation : le manifest n'est déclaré que pour le back-office ; le site client ne s'installe pas (decisions.md §11).
  // Hors de /admin, car le navigateur le demande sans cookie et serait renvoyé vers la connexion.
  manifest: "/equipe.webmanifest",
  appleWebApp: { capable: true, title: "MBZ équipe", statusBarStyle: "default" },
};

// `cover` : le contenu peut s'étendre sous l'encoche ; la coque compense avec env(safe-area-inset-*).
export const viewport: Viewport = { viewportFit: "cover", width: "device-width", initialScale: 1, themeColor: "#F2EFE8" };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${inter.variable} ${montserrat.variable} ${unbounded.variable}`}>
      <ServiceWorkerRegister />
      {children}
    </div>
  );
}
