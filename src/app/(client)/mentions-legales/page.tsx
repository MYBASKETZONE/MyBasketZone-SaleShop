import type { Metadata } from "next";
import Link from "next/link";

import { getShopInfo } from "@/db/queries/shop";
import { LEGAL, LEGAL_COMPLETE } from "@/lib/legal";
import { formatNational } from "@/lib/rules/phone";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { Star } from "../_components/logo";

export const metadata: Metadata = {
  title: "Mentions légales",
  description: "Éditeur, hébergement et données personnelles du site Mybasketzone.",
};

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <li>
      {label} : {value ? <strong>{value}</strong> : <strong style={{ color: "var(--st-wait-fg)" }}>[à compléter]</strong>}
    </li>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} style={{ background: "var(--surface)", borderRadius: 24, padding: "20px 18px 22px", display: "flex", flexDirection: "column", gap: 10, scrollMarginTop: 90 }}>
      <h2 id={`${id}-t`} className="f-disp" style={{ fontSize: 19, lineHeight: 1.25 }}>{title}</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, lineHeight: 1.6, fontSize: 15 }}>{children}</div>
    </section>
  );
}

const list: React.CSSProperties = { listStyle: "disc", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 };

/** Mentions légales : proposition de Claude, à faire relire. L'identité de l'éditeur vient de `src/lib/legal.ts` (non inventée). */
export default async function LegalPage() {
  const shop = await getShopInfo();
  const wa = whatsappLink(shop.whatsappE164, "Bonjour, j’ai une question sur vos mentions légales");
  const phone = shop.whatsappE164 ? `+229 ${formatNational(shop.whatsappE164.replace(/^\+229/, ""))}` : null;

  return (
    <div className="wrap" style={{ paddingTop: 16, paddingBottom: 48, maxWidth: 760, display: "flex", flexDirection: "column", gap: 14 }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />Mybasketzone
        </span>
        <h1 className="f-disp page-title">Mentions légales</h1>
      </header>

      {!LEGAL_COMPLETE && (
        <p role="note" style={{ padding: "14px 16px", borderRadius: 18, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
          Version provisoire : les informations d’identité de l’éditeur marquées « à compléter » seront ajoutées dès réception.
        </p>
      )}

      <Section id="editeur" title="Éditeur du site">
        <ul style={list}>
          <Field label="Raison sociale" value={LEGAL.companyName} />
          <Field label="Adresse" value={LEGAL.address} />
          <Field label="RCCM" value={LEGAL.rccm} />
          <Field label="IFU" value={LEGAL.ifu} />
          <Field label="Responsable de la publication" value={LEGAL.publisher} />
          <li>Contact : sur WhatsApp{phone ? <> au <strong>{phone}</strong></> : ""}, de 8 h à 23 h, 7 jours sur 7.</li>
        </ul>
      </Section>

      <Section id="hebergement" title="Hébergement et prestataires techniques">
        <ul style={list}>
          <li>Site hébergé par <strong>Netlify, Inc.</strong>, 512 2nd Street, Suite 200, San Francisco, CA 94107, États-Unis.</li>
          <li>Base de données : <strong>Neon</strong> (PostgreSQL géré). Photos des produits : <strong>Cloudinary</strong>.</li>
          <li>Ces prestataires traitent les données pour le compte de la boutique, uniquement pour faire fonctionner le site.</li>
        </ul>
      </Section>

      <Section id="propriete" title="Propriété intellectuelle">
        <p>Le nom, le logo, les textes et la mise en page du site appartiennent à Mybasketzone. Les marques et modèles de sneakers cités appartiennent à leurs propriétaires respectifs et ne sont présentés que pour la vente des produits authentiques proposés.</p>
        <p>Les photos des produits ne peuvent pas être reprises sans autorisation.</p>
      </Section>

      <Section id="donnees" title="Données personnelles">
        <ul style={list}>
          <li>Données collectées : prénom, nom et numéro WhatsApp, pour traiter et suivre votre commande. Aucun compte, aucun mot de passe de client.</li>
          <li>Cookies : uniquement ceux nécessaires au panier et à la protection contre les abus. Pas de publicité ni de suivi publicitaire.</li>
          <li>Vos droits : accès, correction ou suppression de vos données, sur simple demande par WhatsApp. Les écritures comptables obligatoires sont conservées.</li>
          <li>Plus de détails : <Link href="/cgv#donnees" className="ulink">conditions de vente, section Données personnelles</Link></li>
        </ul>
      </Section>

      <Section id="droit" title="Droit applicable">
        <p>Le site et les ventes sont soumis au droit béninois. En cas de désaccord, une solution à l’amiable est recherchée d’abord avec l’équipe sur WhatsApp.</p>
        {wa && <a href={wa} className="btn btn-ink" target="_blank" rel="noopener" style={{ alignSelf: "flex-start" }}>Écrire sur WhatsApp</a>}
      </Section>

      <p style={{ fontSize: 14, color: "var(--text-2)" }}>
        <Link href="/cgv" className="ulink">Conditions de vente</Link> · <Link href="/catalogue" className="ulink">Retour au catalogue</Link>
      </p>
    </div>
  );
}
