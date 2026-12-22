import Link from "next/link";

import type { PublicCampaign } from "@/db/queries/preorders";
import { formatFcfa } from "@/lib/rules/money";
import { formatCampaignShort } from "@/lib/rules/time";

import { CampaignCollage } from "./campaign-collage";
import { IconChevron } from "./icons";
import { Scrap, TornPhoto } from "./torn";

/** Au-delà, la liste de l'encart renvoie à la page de la campagne. */
const LISTED = 3;

const total = (m: PublicCampaign["models"][number]) => m.sizes.reduce((n, s) => n + s.remaining, 0);

/** Encart d'une campagne (accueil et liste des précommandes) : photos, modèles, prix et paires restantes. */
export function PreorderBanner({ campaign }: { campaign: PublicCampaign }) {
  const upcoming = campaign.phase === "upcoming";
  const when = upcoming ? `Ouvre le ${formatCampaignShort(new Date(campaign.startsAt))}` : `Fin le ${formatCampaignShort(new Date(campaign.endsAt))}`;
  const count = campaign.models.length;
  const left = campaign.models.reduce((n, m) => n + total(m), 0);

  return (
    <Link href={`/precommande/${campaign.slug}`} className="camp-banner">
      <span aria-hidden="true" className="camp-banner-paper hide-m">
        <TornPhoto src={null} alt="" width={320} height={140} seed={71} rotate={-3} />
      </span>
      <span aria-hidden="true" className="camp-banner-paper hide-d">
        <TornPhoto src={null} alt="" width={190} height={90} seed={73} rotate={-5} />
      </span>
      <span className="camp-banner-card">
        <span className="camp-banner-photos hide-m">
          <CampaignCollage models={campaign.models} size="banner" />
        </span>
        <span className="camp-banner-body">
          <span className="camp-banner-head">
            <Scrap tone="pre" rotate={-2} size={10.5}>Précommande</Scrap>
            <span style={{ font: "600 13px var(--font-body)", color: "var(--text-2)" }}>{when}</span>
          </span>
          <span className="f-disp camp-banner-title">{campaign.name}</span>
          <span className="camp-banner-list hide-m">
            {campaign.models.slice(0, LISTED).map((m) => (
              <span key={m.productId} className="camp-banner-row">
                <strong>{m.brand} {m.name}</strong>
                <span style={{ display: "flex", gap: 14, whiteSpace: "nowrap" }}>
                  <span className="f-disp" style={{ fontSize: 14 }}>{formatFcfa(m.priceFcfa)}</span>
                  {!upcoming && <span style={{ color: "var(--text-2)" }}>{total(m) === 0 ? "Complet" : `${total(m)} restante${total(m) > 1 ? "s" : ""}`}</span>}
                </span>
              </span>
            ))}
            {count > LISTED && <span style={{ paddingTop: 10, fontSize: 13, color: "var(--text-2)" }}>et {count - LISTED} autre{count - LISTED > 1 ? "s" : ""} modèle{count - LISTED > 1 ? "s" : ""}</span>}
          </span>
          <span className="camp-banner-thumbs hide-d">
            <CampaignCollage models={campaign.models} size="bannerSmall" />
          </span>
          <span className="hide-d" style={{ fontSize: 13, color: "var(--text-2)" }}>
            {count} modèle{count > 1 ? "s" : ""} à prix spécial{!upcoming && ` · ${left} paire${left > 1 ? "s" : ""} encore disponible${left > 1 ? "s" : ""}`}
          </span>
          <span className="hide-d" style={{ display: "flex", alignItems: "center", gap: 4, font: "700 14px var(--font-body)" }}>
            Voir la campagne
            <IconChevron size={16} />
          </span>
        </span>
        <span className="btn btn-ink hide-m" style={{ flex: "none" }}>
          Voir la campagne
          <IconChevron size={18} />
        </span>
      </span>
    </Link>
  );
}
