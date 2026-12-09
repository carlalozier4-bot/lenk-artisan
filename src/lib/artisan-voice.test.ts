import { describe, expect, it } from "vitest";
import { docTotal, parseVoiceCustomer, parseVoiceLines, parseVoiceOrder } from "./artisan";

describe("dictée et devis", () => {
  it("lit une cliente dictée", () => {
    const c = parseVoiceCustomer(
      "Julie Martin julie point martin arobase gmail point com 06 12 34 56 78",
    );
    expect(c.email).toBe("julie.martin@gmail.com");
    expect(c.phone.replace(/\s/g, "")).toBe("0612345678");
    expect(c.first_name).toBe("Julie");
  });
  it("lit une commande dictée", () => {
    const o = parseVoiceOrder(
      "2 coffrets Rideau rouge pour Julie Martin",
      [{ id: "p1", name: "Rideau rouge" }],
      [{ id: "c1", first_name: "Julie", last_name: "Martin" }],
    );
    expect(o).toEqual({ product_id: "p1", quantity: 2, customer_id: "c1" });
  });
  it("lit des lignes de devis et fait le total", () => {
    const l = parseVoiceLines("40 bougies mariage à 6,50 euros, 1 livraison à 15 euros");
    expect(l).toHaveLength(2);
    expect(docTotal(l, 10, 0)).toBe(265);
  });
});

import { boxPour } from "./artisan";
describe("coffret complet", () => {
  it("additionne la cire et le parfum de toutes les pièces", () => {
    const r = boxPour(
      [
        { id: "a", name: "Bougie", kind: "Bougie", mold_volume_ml: 130, scent_rate: 10, per_box: 1 },
        { id: "b", name: "Cœur", kind: "Fondant", mold_volume_ml: 10, scent_rate: 10, per_box: 4 },
        { id: "c", name: "Feuille", kind: "Fondant", per_box: 2 },
      ],
      3,
      0,
    );
    expect(r.lines[0]).toMatchObject({ count: 3, waxG: 320, fragranceG: 32 });
    expect(r.lines[1]).toMatchObject({ count: 12, waxG: 99 });
    expect(r.missing).toBe(1);
  });
});
