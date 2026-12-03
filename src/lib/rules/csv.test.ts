import { describe, expect, it } from "vitest";

import { parseCsv } from "./csv";

describe("lecteur CSV", () => {
  it("lit des lignes simples", () => expect(parseCsv("a,b\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]));
  it("gère les guillemets, virgules et guillemets doublés", () =>
    expect(parseCsv('nom,note\n"Nike, Dunk","dit ""ok"""\n')).toEqual([["nom", "note"], ["Nike, Dunk", 'dit "ok"']]));
  it("détecte le point-virgule et ignore le BOM", () =>
    expect(parseCsv("﻿Nom;Qté\nDunk;5")).toEqual([["Nom", "Qté"], ["Dunk", "5"]]));
  it("détecte la tabulation et les fins de ligne Windows", () =>
    expect(parseCsv("a\tb\r\n1\t2\r\n")).toEqual([["a", "b"], ["1", "2"]]));
  it("saut de ligne dans une cellule entre guillemets", () =>
    expect(parseCsv('a,b\n"x\ny",2')).toEqual([["a", "b"], ["x\ny", "2"]]));
  it("ignore les lignes vides", () => expect(parseCsv("a,b\n,\n\n1,2")).toEqual([["a", "b"], ["1", "2"]]));
});
