import { TornEdge } from "./torn";

/** « Ce qui se passe ensuite » : feuille blanche déchirée, scotch, bulle de message. */
export function NextSteps({ hours }: { hours: number }) {
  const steps = [
    { title: `Vos paires sont réservées ${hours} h`, text: "Le compte à rebours démarre à la validation." },
    { title: "WhatsApp s’ouvre avec votre référence", bubble: true },
    { title: "Envoyez le message tel quel", text: "Le montant n’y figure pas : celui qui fait foi est sur votre page de suivi. Réponse de 8 h à 23 h, 7 j/7." },
  ];
  return (
    <section aria-labelledby="next-title" style={{ position: "relative", background: "var(--surface)", padding: "26px 20px 28px", filter: "drop-shadow(0 1px 1px rgba(0,0,0,.1)) drop-shadow(0 6px 12px rgba(0,0,0,.06))" }}>
      <TornEdge seed={61} amp={3} solid="bottom" placement="above" color="#FFFFFF" core={false} shadow={false} />
      <span className="tape" style={{ width: 70, top: -10, left: "46%", transform: "rotate(-3deg)" }} aria-hidden="true" />
      <h2 id="next-title" className="f-lab" style={{ fontSize: 10, marginBottom: 16 }}>Ce qui se passe ensuite</h2>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 18 }}>
        {steps.map((s, i) => (
          <li key={s.title} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <span className="f-disp" aria-hidden="true" style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--primary)", color: "#fff", display: "grid", placeItems: "center", fontSize: 12, flex: "none" }}>{i + 1}</span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ font: "700 15px var(--font-body)" }}>{s.title}</h3>
              {s.text && <p style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.5, marginTop: 4 }}>{s.text}</p>}
              {s.bubble && (
                <p style={{ marginTop: 8, padding: "12px 16px", borderRadius: "18px 18px 18px 6px", background: "var(--primary-soft)", fontSize: 15, lineHeight: 1.4 }}>
                  Bonjour, je confirme ma commande <b>MBZ-••••••</b>
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
