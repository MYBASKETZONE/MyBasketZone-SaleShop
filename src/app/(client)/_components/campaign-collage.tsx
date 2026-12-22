import { thumbnailUrl } from "@/lib/rules/catalog";

import { TornPhoto } from "./torn";

type Model = { productId: string; brand: string; name: string; imageUrl: string | null };

/** Tailles de la maquette : hero de campagne (desktop, mobile) et encart d'accueil (desktop, mobile). */
const SIZES = {
  hero: { width: 300, height: 190, overlap: 90, drops: [0, 70, 20], padding: 14, tape: { width: 80, top: -11, left: 110 } },
  heroSmall: { width: 150, height: 100, overlap: 50, drops: [0, 26, 6], padding: 6, tape: { width: 48, top: -9, left: 50 } },
  banner: { width: 200, height: 130, overlap: 60, drops: [0, 34, 8], padding: 8, tape: null },
  bannerSmall: { width: 96, height: 72, overlap: 26, drops: [0, 0, 0], padding: 4, tape: null },
} as const;

const ROTATIONS = [-5, 4, -2];

/** Les trois premiers modèles d'une campagne, en photos arrachées qui se chevauchent. */
export function CampaignCollage({ models, size }: { models: Model[]; size: keyof typeof SIZES }) {
  const s = SIZES[size];
  return (
    <>
      {models.slice(0, 3).map((m, i) => (
        <span key={m.productId} style={{ position: "relative", flex: "none", zIndex: 3 - i, marginLeft: i === 0 ? 0 : -s.overlap, marginTop: s.drops[i] }}>
          <TornPhoto
            src={m.imageUrl && thumbnailUrl(m.imageUrl, s.width * 2)}
            alt={`${m.brand} ${m.name}`}
            width={s.width}
            height={s.height}
            seed={61 + i * 13}
            rotate={ROTATIONS[i]}
            padding={s.padding}
            priority={size === "hero" || size === "heroSmall"}
            tape={i === 0 && s.tape ? { ...s.tape, transform: "rotate(-4deg)" } : undefined}
          />
        </span>
      ))}
    </>
  );
}
