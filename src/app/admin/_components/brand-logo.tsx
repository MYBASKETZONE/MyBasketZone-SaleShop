import Image from "next/image";

/** Proportions de Logo_Vert_MBZ une fois les marges retirées (178 × 127). */
const RATIO = 127 / 178;

/**
 * Logo vert du back-office (public/assets/Logo_Vert_MBZ.png, variantes générées par scripts/make-logos.py).
 * Il suit le thème : version d'origine en Papier, traits clairs en Encre. L'original est petit : au-delà de 180 px
 * de large il perd en netteté — la page de connexion garde donc le logo de la maquette en attendant une version HD.
 */
export function BrandLogo({ width, alt = "Mybasketzone" }: { width: number; alt?: string }) {
  const common = { width, height: Math.round(width * RATIO), unoptimized: true, loading: "eager" as const };
  return (
    <>
      <Image {...common} alt={alt} src="/assets/logo/vert.png" className="logo-light" />
      <Image {...common} alt={alt} src="/assets/logo/vert-sombre.png" className="logo-dark" />
    </>
  );
}
