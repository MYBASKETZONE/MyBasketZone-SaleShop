/** Contenu provisoire d'un écran pas encore construit (le titre est affiché par la coque). */
export function PageStub({ note }: { note?: string }) {
  return (
    <div className="card" style={{ padding: 24 }}>
      <p className="muted" style={{ margin: 0 }}>{note ?? "Cet écran sera construit à partir de la maquette."}</p>
    </div>
  );
}
