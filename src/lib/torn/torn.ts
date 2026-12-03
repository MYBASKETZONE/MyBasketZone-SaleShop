/**
 * Mybasketzone — « Torn » V2 : générateur des bords de papier déchiré.
 * Portage TypeScript de la logique utilisée pour la maquette (docs/design/client/*.dc.html).
 * Fonctions pures, sans dépendance. Le rendu est déterministe pour une graine donnée :
 * utiliser une graine FIXE par emplacement (ex. hash de l’id du composant) pour éviter
 * tout écart entre rendu serveur et client (hydratation).
 *
 * Anatomie d’une déchirure (voir V2Systeme, section 01) :
 *  1. couche colorée : bord irrégulier sur 3 échelles (ondulation ~44 px, dents ~11 px, éclats aléatoires) ;
 *  2. âme blanche : 1,4 à 4,9 px de papier blanc qui dépasse, avec des fibres de 0,8 à 2,8 px ;
 *  3. ombre portée : filter: drop-shadow(0 1.5px 1.2px rgba(0,0,0,.30)) drop-shadow(0 4px 6px rgba(0,0,0,.10)).
 * Les formes exactes diffèrent des captures (autre générateur aléatoire) : seul le caractère compte.
 */

export type Pt = { x: number; y: number; rim: number };

/** PRNG mulberry32 (déterministe). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uni = (r: () => number, a: number, b: number) => a + (b - a) * r();

/** Bruit 1D lissé (value noise, interpolation smoothstep). */
function vnoise(length: number, seed: number, spacing: number, amp: number) {
  const r = rng(seed);
  const k = Array.from({ length: Math.ceil(length / spacing) + 4 }, () => uni(r, -1, 1));
  return (x: number) => {
    const i = Math.floor(x / spacing);
    let t = x / spacing - i;
    t = t * t * (3 - 2 * t);
    return amp * (k[i] * (1 - t) + k[i + 1] * t);
  };
}

/** Profil d’un bord déchiré : décalage y et largeur d’âme blanche (rim) le long de l’axe. */
export function profile(length: number, seed: number, amp = 4, step = 2): Pt[] {
  const f1 = vnoise(length, seed, 44, amp), f2 = vnoise(length, seed + 1, 11, amp * 0.5), g = vnoise(length, seed + 3, 7, 1);
  const r = rng(seed + 2);
  const pts: Pt[] = [];
  for (let x = 0; x < length; x += uni(r, step * 0.5, step * 1.5)) {
    let y = f1(x) + f2(x) + uni(r, -amp * 0.25, amp * 0.25);
    if (r() < 0.03) y += uni(r, amp * 0.6, amp * 1.2); // éclat
    pts.push({ x, y, rim: 1.4 + 2.6 * Math.abs(g(x)) + uni(r, 0, 0.9) });
  }
  pts.push({ x: length, y: f1(length) + f2(length), rim: 2 });
  return pts;
}

export type Tear = { viewBox: string; height: number; color: string; core: string; fibers: string };

/**
 * Bord horizontal.
 * solid = 'top'    : le papier pend et se déchire en bas → placer SOUS le bloc (top:100%).
 * solid = 'bottom' : le papier remonte et se déchire en haut → bas d’un bloc, ou AU-DESSUS d’une feuille (bottom:100%).
 * Rendu : <svg viewBox preserveAspectRatio="none" style="position:absolute;left:0;width:100%;height:{height}px">
 *           <path d={core} fill="#FFFFFF"/> <path d={fibers} stroke="#FFFFFF" stroke-width=".6" opacity=".9" fill="none"/>
 *           <path d={color} fill="var(--primary)"/> </svg>
 * Âme blanche : uniquement sur fond coloré (vert, tint). Feuille blanche sur fond clair : pas d’âme, ombre seule.
 */
export function tear(width: number, seed: number, amp = 4, solid: 'top' | 'bottom' = 'top'): Tear {
  const pts = profile(width, seed, amp);
  const base = amp * 1.9 + 1, h = base + amp * 1.9 + 7;
  const Y = (y: number) => (solid === 'top' ? y : h - y);
  const line = (dy: (p: Pt) => number) =>
    `M0 ${Y(0).toFixed(1)} ` + pts.map((p) => `L${p.x.toFixed(1)} ${Y(base + p.y + dy(p)).toFixed(1)}`).join(' ') + ` L${width} ${Y(0).toFixed(1)} Z`;
  const r = rng(seed + 9);
  let fibers = '';
  for (let i = 0; i < Math.floor(width / 4); i++) {
    const p = pts[Math.floor(r() * pts.length)];
    const y = base + p.y + p.rim, ln = uni(r, 0.8, 2.8);
    fibers += `M${p.x.toFixed(1)} ${Y(y - 0.3).toFixed(1)} l${uni(r, -1.6, 1.6).toFixed(1)} ${(solid === 'top' ? ln : -ln).toFixed(1)} `;
  }
  return { viewBox: `0 0 ${width} ${h.toFixed(1)}`, height: +h.toFixed(1), color: line(() => 0), core: line((p) => p.rim), fibers };
}

/** Bande déchirée des deux côtés (bandeaux « Nouvel arrivage », réassurance). Renvoie les chemins pour un viewBox width×height. */
export function strip(width: number, height: number, seed: number, amp = 3.2) {
  const t = profile(width, seed, amp), b = profile(width, seed + 50, amp), m = amp * 1.9 + 1;
  const poly = (top: [number, number][], bot: [number, number][]) =>
    'M' + top.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L') + ' L' + [...bot].reverse().map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L') + ' Z';
  const color = poly(t.map((p) => [p.x, m + p.y]), b.map((p) => [p.x, height - m - p.y]));
  const core = poly(t.map((p) => [p.x, m + p.y - p.rim]), b.map((p) => [p.x, height - m - p.y + p.rim]));
  return { viewBox: `0 0 ${width} ${height}`, color, core };
}

/**
 * Photo arrachée : rectangle aux 4 bords déchirés.
 * outer → calque blanc (âme), inner → calque photo (fond var(--primary-tint), image en mix-blend-mode:multiply).
 * Parent : filter: drop-shadow(0 1px 1px rgba(0,0,0,.28)) drop-shadow(0 8px 14px rgba(0,0,0,.16)); rotation ±2 à 7°.
 */
export function tornRect(w: number, h: number, seed: number, amp = 3.2) {
  const pts: { x: number; y: number; nx: number; ny: number; rim: number }[] = [];
  [w, h, w, h].forEach((L, side) => {
    for (const p of profile(L, seed + side * 31, amp, 2.4)) {
      const d = Math.abs(p.y) * 0.9 + 0.4, s = p.x;
      if (side === 0) pts.push({ x: s, y: d, nx: 0, ny: 1, rim: p.rim });
      else if (side === 1) pts.push({ x: w - d, y: s, nx: -1, ny: 0, rim: p.rim });
      else if (side === 2) pts.push({ x: w - s, y: h - d, nx: 0, ny: -1, rim: p.rim });
      else pts.push({ x: d, y: h - s, nx: 1, ny: 0, rim: p.rim });
    }
  });
  const fmt = (a: [number, number][]) => 'polygon(' + a.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',') + ')';
  return {
    outer: fmt(pts.map((p) => [p.x, p.y])),
    inner: fmt(pts.map((p) => [p.x + p.nx * (p.rim + 1.2), p.y + p.ny * (p.rim + 1.2)])),
  };
}

/**
 * Étiquettes « bout de papier » (Nouveau, Plus que 2, Précommande, Réservée, prix…).
 * Polygones en %, indépendants de la largeur du texte : les 6 variantes de la maquette, à l’identique.
 * Structure : <span style="filter:drop-shadow(0 1px .8px rgba(0,0,0,.35)) drop-shadow(0 3px 4px rgba(0,0,0,.12));transform:rotate(±2–4deg)">
 *   <span style="position:absolute;inset:0;background:#FFF;clip-path:{outer}"/>
 *   <span style="padding:6px 17px 6px 16px;background:{fond};clip-path:{inner};font:800 10–12px Inter;text-transform:uppercase;letter-spacing:.03em">texte</span>
 * </span>
 * Couleurs : Nouveau = accent/texte ; Plus que 2 = urgency/texte ; Précommande = primary/blanc (sur fond clair) ou primary-soft/primary (sur vert) ;
 * Réservée et prix = surface/texte ; promo = primary-soft/primary.
 */
export const SCRAPS: { outer: string; inner: string }[] = [
  {
    "outer": "polygon(1.7% 0.0%,12.0% 5.4%,30.0% 0.0%,50.0% 2.2%,70.0% 1.6%,88.0% 6.5%,94.8% 100.0%,98.4% 87.5%,98.8% 75.0%,95.0% 62.5%,94.8% 50.0%,95.7% 37.5%,96.0% 25.0%,99.8% 12.5%,98.6% 0.0%,88.0% 98.5%,70.0% 99.3%,50.0% 97.7%,30.0% 93.5%,12.0% 95.8%,3.0% 100.0%,4.7% 87.5%,5.1% 75.0%,2.5% 62.5%,4.3% 50.0%,3.1% 37.5%,4.5% 25.0%,1.4% 12.5%)",
    "inner": "polygon(8.7% 16.7%,19.0% 24.4%,36.0% 9.6%,46.1% 20.1%,64.3% 20.6%,82.0% 25.5%,89.7% 82.1%,91.5% 69.5%,93.6% 63.2%,88.8% 46.8%,90.2% 33.7%,88.6% 54.9%,91.8% 39.4%,93.4% 27.6%,94.2% 10.5%,82.1% 80.3%,66.2% 82.4%,45.4% 84.8%,37.3% 77.1%,16.0% 82.9%,8.3% 84.3%,11.1% 70.5%,9.9% 59.2%,8.2% 49.9%,9.6% 35.7%,10.0% 55.2%,9.2% 38.8%,7.8% 25.5%)"
  },
  {
    "outer": "polygon(2.7% 0.0%,12.0% 4.6%,30.0% 6.8%,50.0% 6.4%,70.0% 2.1%,88.0% 4.7%,96.3% 100.0%,99.0% 87.5%,94.8% 75.0%,96.3% 62.5%,99.6% 50.0%,95.9% 37.5%,96.3% 25.0%,97.1% 12.5%,99.9% 0.0%,88.0% 98.9%,70.0% 96.3%,50.0% 98.4%,30.0% 96.3%,12.0% 98.8%,4.4% 100.0%,1.0% 87.5%,5.2% 75.0%,2.2% 62.5%,4.4% 50.0%,4.4% 37.5%,4.5% 25.0%,2.4% 12.5%)",
    "inner": "polygon(8.1% 12.9%,16.6% 22.4%,37.2% 21.7%,43.3% 21.6%,63.5% 13.6%,83.4% 16.8%,90.8% 85.8%,91.8% 70.4%,90.0% 62.3%,90.0% 46.1%,95.9% 36.8%,92.3% 53.4%,88.9% 35.8%,91.3% 30.9%,95.2% 9.5%,82.2% 83.9%,63.9% 78.6%,45.0% 83.2%,37.2% 85.5%,15.7% 84.0%,8.5% 82.8%,8.1% 72.0%,11.4% 59.2%,5.7% 53.3%,8.1% 33.9%,11.3% 49.4%,8.8% 38.9%,9.0% 28.3%)"
  },
  {
    "outer": "polygon(4.5% 0.0%,12.0% 5.4%,30.0% 3.3%,50.0% 1.1%,70.0% 2.0%,88.0% 1.9%,99.1% 100.0%,95.8% 87.5%,96.6% 75.0%,97.4% 62.5%,96.2% 50.0%,95.8% 37.5%,96.2% 25.0%,97.3% 12.5%,95.5% 0.0%,88.0% 97.4%,70.0% 93.6%,50.0% 99.2%,30.0% 94.8%,12.0% 96.0%,4.6% 100.0%,3.8% 87.5%,2.2% 75.0%,2.2% 62.5%,3.0% 50.0%,2.2% 37.5%,3.5% 25.0%,0.5% 12.5%)",
    "inner": "polygon(9.1% 15.9%,17.0% 16.7%,36.1% 19.0%,43.4% 14.3%,64.2% 19.2%,81.2% 13.2%,93.7% 89.0%,92.1% 77.2%,90.1% 62.1%,92.6% 45.1%,89.3% 31.6%,91.6% 47.5%,92.4% 38.0%,90.7% 30.0%,89.4% 17.3%,82.1% 87.0%,66.3% 83.3%,45.9% 83.7%,35.7% 79.9%,17.3% 79.9%,10.5% 84.0%,8.8% 73.1%,5.8% 56.7%,7.4% 51.7%,9.5% 39.4%,6.7% 48.4%,7.2% 38.0%,5.6% 26.1%)"
  },
  {
    "outer": "polygon(1.4% 0.0%,12.0% 1.0%,30.0% 1.1%,50.0% 5.3%,70.0% 6.8%,88.0% 4.1%,95.4% 100.0%,95.9% 87.5%,95.1% 75.0%,97.8% 62.5%,96.2% 50.0%,94.7% 37.5%,96.4% 25.0%,95.2% 12.5%,95.0% 0.0%,88.0% 94.4%,70.0% 94.9%,50.0% 96.8%,30.0% 94.3%,12.0% 94.7%,4.8% 100.0%,5.4% 87.5%,2.6% 75.0%,4.0% 62.5%,5.4% 50.0%,4.9% 37.5%,4.3% 25.0%,1.9% 12.5%)",
    "inner": "polygon(8.7% 16.5%,15.5% 16.8%,36.7% 17.4%,45.3% 17.8%,65.0% 24.5%,81.9% 22.8%,91.4% 85.9%,89.0% 74.4%,87.8% 60.4%,92.1% 46.6%,90.8% 33.4%,88.9% 54.0%,92.5% 35.7%,91.4% 28.5%,87.8% 16.4%,81.6% 80.3%,63.7% 82.0%,44.7% 78.4%,36.1% 81.6%,16.8% 82.4%,10.3% 89.6%,11.0% 77.8%,6.7% 62.4%,10.5% 49.8%,11.3% 34.8%,8.9% 47.5%,9.2% 42.8%,6.4% 30.9%)"
  },
  {
    "outer": "polygon(0.5% 0.0%,12.0% 0.9%,30.0% 2.9%,50.0% 1.9%,70.0% 0.3%,88.0% 2.4%,96.3% 100.0%,97.4% 87.5%,97.1% 75.0%,99.0% 62.5%,96.8% 50.0%,95.9% 37.5%,99.0% 25.0%,99.2% 12.5%,97.2% 0.0%,88.0% 94.3%,70.0% 96.2%,50.0% 98.5%,30.0% 99.6%,12.0% 99.3%,4.9% 100.0%,0.6% 87.5%,2.2% 75.0%,1.8% 62.5%,3.3% 50.0%,0.5% 37.5%,0.0% 25.0%,2.2% 12.5%)",
    "inner": "polygon(7.9% 16.6%,17.9% 15.4%,36.9% 13.0%,43.4% 19.2%,65.3% 16.6%,83.2% 18.0%,91.8% 89.0%,89.9% 76.4%,92.6% 63.4%,93.5% 51.5%,93.1% 37.5%,90.5% 46.6%,91.5% 35.1%,93.7% 31.2%,90.5% 17.9%,80.7% 78.5%,64.3% 81.5%,45.4% 80.2%,35.4% 83.5%,16.2% 89.5%,10.6% 81.2%,5.8% 76.0%,7.3% 56.2%,6.2% 49.4%,9.6% 38.5%,5.9% 48.6%,6.8% 35.0%,6.3% 25.6%)"
  },
  {
    "outer": "polygon(0.2% 0.0%,12.0% 5.5%,30.0% 4.9%,50.0% 2.2%,70.0% 3.6%,88.0% 3.8%,96.7% 100.0%,98.7% 87.5%,98.9% 75.0%,98.2% 62.5%,99.9% 50.0%,97.1% 37.5%,97.0% 25.0%,98.4% 12.5%,99.1% 0.0%,88.0% 96.6%,70.0% 93.1%,50.0% 97.2%,30.0% 95.2%,12.0% 95.0%,2.2% 100.0%,0.5% 87.5%,3.7% 75.0%,3.4% 62.5%,4.6% 50.0%,4.6% 37.5%,4.0% 25.0%,5.3% 12.5%)",
    "inner": "polygon(5.4% 15.7%,17.8% 20.8%,34.4% 23.0%,43.8% 13.9%,62.5% 13.4%,82.4% 15.7%,93.1% 81.8%,91.2% 70.5%,93.9% 60.2%,91.5% 53.4%,93.9% 39.5%,93.4% 47.4%,89.6% 39.6%,93.7% 22.7%,93.9% 16.8%,80.7% 87.4%,65.7% 83.6%,42.9% 82.2%,34.8% 80.3%,16.7% 82.5%,8.6% 90.6%,6.9% 77.5%,8.4% 64.0%,7.9% 45.7%,12.1% 35.9%,10.2% 54.8%,10.9% 34.2%,12.5% 29.2%)"
  }
];
