import Link from "next/link";

import { getShopInfo } from "@/db/queries/shop";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { TornEdge } from "./torn";
import { Year } from "./year";
import { FooterLogo } from "./logo";

/** Grain de papier (filtre SVG défini une fois dans le layout). */
function Grain({ opacity }: { opacity: number }) {
  return (
    <svg aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", mixBlendMode: "screen", opacity }}>
      <rect width="100%" height="100%" filter="url(#mbz-grain)" />
    </svg>
  );
}

export async function Footer() {
  const shop = await getShopInfo();
  const wa = whatsappLink(shop.whatsappE164);
  // Pas de lien inventé : Instagram, TikTok et Guide des tailles n'apparaissent qu'une fois leurs pages
  // ou adresses fournies (decisions.md).
  return (
    <footer className="ft on-dark">
      <TornEdge seed={11} amp={4.2} solid="bottom" placement="above" />
      <Grain opacity={0.07} />

      {/* Mobile */}
      <div className="hide-d" style={{ position: "relative", padding: "22px 20px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        <FooterLogo width={170} />
        <nav aria-label="Liens du site" style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: "0 16px" }}>
          <Link href="/catalogue" className="ft-link">Catalogue</Link>
          <Link href="/precommandes" className="ft-link">Précommandes</Link>
          <Link href="/suivi" className="ft-link">Suivre ma commande</Link>
          <Link href="/cgv" className="ft-link">Conditions de vente</Link>
          <Link href="/mentions-legales" className="ft-link">Mentions légales</Link>
        </nav>
        {wa && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a href={wa} className="chip ft-chip">WhatsApp</a>
          </div>
        )}
        <p style={{ fontSize: 12.5, lineHeight: 1.55, color: "var(--text-on-primary-2)" }}>
          Paiement et livraison se règlent avec l’équipe sur WhatsApp.
          <br />© <Year /> Mybasketzone
        </p>
      </div>

      {/* Desktop */}
      <div className="hide-m">
        <div className="wrap" style={{ position: "relative", padding: "30px 32px 20px", display: "flex", flexWrap: "wrap", gap: 32, justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 340 }}>
            <FooterLogo width={220} />
            <p style={{ fontSize: 14, lineHeight: 1.55, color: "var(--text-on-primary-2)" }}>
              Sneakers à Cotonou. Réservation en ligne ; paiement et livraison se règlent avec l’équipe sur WhatsApp.
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <span className="f-lab" style={{ fontSize: 10, color: "var(--text-on-primary-2)", marginBottom: 4 }}>Boutique</span>
            <Link href="/catalogue" className="dlink" style={{ color: "#FFFFFF", fontWeight: 500, minHeight: 30 }}>Catalogue</Link>
            <Link href="/catalogue?tri=nouveautes" className="dlink" style={{ color: "#FFFFFF", fontWeight: 500, minHeight: 30 }}>Nouveautés</Link>
            <Link href="/precommandes" className="dlink" style={{ color: "#FFFFFF", fontWeight: 500, minHeight: 30 }}>Précommandes</Link>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <span className="f-lab" style={{ fontSize: 10, color: "var(--text-on-primary-2)", marginBottom: 4 }}>Aide</span>
            <Link href="/suivi" className="dlink" style={{ color: "#FFFFFF", fontWeight: 500, minHeight: 30 }}>Suivre ma commande</Link>
            <Link href="/cgv" className="dlink" style={{ color: "#FFFFFF", fontWeight: 500, minHeight: 30 }}>Conditions de vente</Link>
            <Link href="/mentions-legales" className="dlink" style={{ color: "#FFFFFF", fontWeight: 500, minHeight: 30 }}>Mentions légales</Link>
            {wa && <a href={wa} className="dlink" style={{ color: "#FFFFFF", fontWeight: 500, minHeight: 30 }}>Contact WhatsApp</a>}
          </div>
        </div>
        <div className="wrap" style={{ position: "relative", padding: "12px 32px 16px", borderTop: "1px solid var(--primary-hover)", fontSize: 13, color: "var(--text-on-primary-2)" }}>
          © <Year /> Mybasketzone
        </div>
      </div>
    </footer>
  );
}
