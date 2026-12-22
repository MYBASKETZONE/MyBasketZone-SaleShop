"use client";

import { Icon } from "../../_components/icons";

/** Télécharge le rapport au format CSV (séparateur « ; », accents conservés) : Excel l'ouvre directement. */
export function ExportButton({ csv, filename }: { csv: string; filename: string }) {
  function download() {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={download}>
      <Icon name="arrow" />
      <span className="only-d">Exporter (Excel)</span>
      <span className="only-m">Exporter</span>
    </button>
  );
}
