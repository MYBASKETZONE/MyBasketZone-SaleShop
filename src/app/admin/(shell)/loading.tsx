/**
 * Affiché dans la coque pendant le chargement d'une page du back-office (navigation instantanée :
 * la coque reste en place, seul le contenu attend ses données).
 */
export default function Loading() {
  return (
    <div role="status" aria-label="Chargement de la page" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <span className="skel" style={{ height: 20, width: 260 }} />
      <span className="skel" style={{ height: 96 }} />
      <span className="skel" style={{ height: 320 }} />
    </div>
  );
}
