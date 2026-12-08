import { describe, expect, it } from "vitest";
import { FIELDS } from "./immo";
import { mapImport, parseCsv } from "./immo-import";

describe("import CSV", () => {
  it("lit un CSV français et contrôle les lignes", () => {
    const csv =
      "Adresse du logement;Type de bien;Surface habitable (m²);Zone;Propriétaire (bailleur)\n" +
      '"1 rue A, Lyon";Appartement;"45,5";Zone tendue;M. Durand\n;Appartement;10;Zone tendue;X\n';
    const m = mapImport(parseCsv(csv), FIELDS.immo_properties, {});
    expect(m.lines[0]!.values["surface"]).toBe(45.5);
    expect(m.lines[0]!.values["address"]).toBe("1 rue A, Lyon");
    expect(m.lines[1]!.errors.join()).toContain("obligatoire");
  });
});
