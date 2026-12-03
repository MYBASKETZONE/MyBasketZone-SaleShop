import { getShopInfo } from "@/db/queries/shop";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { IconWhatsApp } from "./icons";

/** « Lien de suivi introuvable » (maquette États & erreurs). */
export async function LostLink({ title = "Lien de suivi introuvable", text }: { title?: string; text?: string }) {
  const shop = await getShopInfo();
  const wa = whatsappLink(shop.whatsappE164, "Bonjour, je n’arrive plus à retrouver le lien de suivi de ma commande.");
  return (
    <div style={{ background: "var(--surface)", borderRadius: 28, padding: 22, display: "flex", flexDirection: "column", gap: 12, boxShadow: "0 1px 2px rgba(0,0,0,.05)", maxWidth: 560 }}>
      <h2 className="f-disp" style={{ fontSize: 22 }}>{title}</h2>
      <p style={{ color: "var(--text-2)", lineHeight: 1.5 }}>
        {text ?? "Ce lien n’existe pas ou a été mal copié. Retrouvez-le dans votre conversation WhatsApp avec nous."}
      </p>
      {wa && (
        <a href={wa} className="btn btn-wa" target="_blank" rel="noopener" style={{ width: "100%" }}>
          <IconWhatsApp size={18} />
          Demander mon lien
        </a>
      )}
    </div>
  );
}
