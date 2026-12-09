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
    expect(r.lines[0]).toMatchObject({ count: 3, waxG: 319.1, fragranceG: 31.9 });
    expect(r.lines[1]).toMatchObject({ count: 12, waxG: 98.2 });
    expect(r.missing).toBe(1);
  });
});

describe("fondant au poids (classeur)", () => {
  it("25 g de gingembre à 3 % : 0,8 g de parfum, 24,3 g de cire", () => {
    const r = boxPour([{ id: "g", name: "Gingembre", kind: "Fondant", weight_g: 25, scent_rate: 3, per_box: 1 }], 1, 0);
    expect(r.lines[0]).toMatchObject({ fragranceG: 0.8, waxG: 24.3, byWeight: true });
    const m = boxPour([{ id: "m", name: "Miel", kind: "Fondant", weight_g: 25, scent_rate: 4.9 }], 1, 0);
    expect(m.lines[0]!.fragranceG).toBe(1.2);
    const ro = boxPour([{ id: "r", name: "Rose", kind: "Fondant", weight_g: 25, scent_rate: 7 }], 1, 0);
    expect(ro.lines[0]!.fragranceG).toBe(1.8);
  });
});
