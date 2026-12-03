import { parseCsv } from "@/lib/rules/csv";
import { MAX_IMPORT_FILE_BYTES, type RawTable } from "@/lib/rules/import";

export type ReadResult = { table: RawTable; kind: "xlsx" | "csv"; sheet: string | null };

/** Transforme des lignes de cellules quelconques en table de texte (en-têtes = première ligne non vide). */
function toTable(rows: unknown[][]): RawTable | null {
  const text = rows.map((r) => r.map((c) => (c === null || c === undefined ? "" : c instanceof Date ? c.toISOString().slice(0, 10) : String(c).trim())));
  const nonEmpty = text.filter((r) => r.some((c) => c !== ""));
  if (nonEmpty.length < 2) return null;
  const [headers, ...rest] = nonEmpty;
  const width = headers.length;
  return { headers, rows: rest.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")) };
}

/** Lit un .xlsx ou un .csv dans le navigateur. Lève une Error au message prêt à afficher. */
export async function readImportFile(file: File): Promise<ReadResult> {
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error("Fichier trop lourd (10 Mo maximum).");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt") || file.type === "text/csv") {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes); // export Excel « CSV » ancien format
    }
    const table = toTable(parseCsv(text));
    if (!table) throw new Error("Le fichier ne contient pas de données (il faut une ligne d’en-têtes puis au moins une ligne).");
    return { table, kind: "csv", sheet: null };
  }
  if (name.endsWith(".xlsx")) {
    try {
      const { default: readXlsxFile } = await import("read-excel-file/browser");
      const sheets = await readXlsxFile(file);
      for (const s of sheets) {
        const table = toTable(s.data as unknown[][]);
        if (table) return { table, kind: "xlsx", sheet: s.sheet };
      }
    } catch {
      throw new Error("Impossible de lire ce fichier Excel. Vérifiez qu’il n’est pas protégé ni corrompu.");
    }
    throw new Error("Aucune feuille ne contient de données (il faut une ligne d’en-têtes puis au moins une ligne).");
  }
  throw new Error("Format non pris en charge : choisissez un fichier .xlsx ou .csv.");
}
