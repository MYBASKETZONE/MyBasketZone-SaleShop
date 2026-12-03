import { cacheLife } from "next/cache";

/** Année courante, calculée hors du rendu statique (en cache, rafraîchie au plus une fois par jour). */
export async function Year() {
  "use cache";
  cacheLife("days");
  return <>{new Date().getFullYear()}</>;
}
