import { describe, expect, it } from "vitest";
import { filterStock, lowStock, stockLevel, thresholdOf } from "@/lib/stock-alerts";

const rows = [
  { id: "1", name: "Tube multicouche Ø16", category: "Plomberie", quantity: 50, details: { alertThreshold: 20 } },
  { id: "2", name: "Câble U1000 R2V 3G2,5", category: "Électricité", quantity: 12, details: { alertThreshold: 20 } },
  { id: "3", name: "Chevilles et vis de fixation", category: "Quincaillerie", quantity: 0, details: { alertThreshold: 2 } },
  { id: "4", name: "Sac de ciment 35 kg", category: "Gros œuvre", quantity: 3, details: {} },
];
describe("recherche dans le stock", () => {
  it("ignore accents, majuscules et ordre des mots", () => {
    expect(filterStock(rows, "CABLE electrique").length).toBe(0);
    expect(filterStock(rows, "cable u1000").map((r) => r.id)).toEqual(["2"]);
    expect(filterStock(rows, "multicouche tube").map((r) => r.id)).toEqual(["1"]);
    expect(filterStock(rows, "électricité").map((r) => r.id)).toEqual(["2"]);
  });
  it("sans recherche, applique l'onglet ; avec une recherche, cherche partout", () => {
    expect(filterStock(rows, "", "Plomberie").map((r) => r.id)).toEqual(["1"]);
    expect(filterStock(rows, "", "").length).toBe(4);
    expect(filterStock(rows, "ciment", "Plomberie").map((r) => r.id)).toEqual(["4"]);
  });
});
describe("alertes de baisse de stock", () => {
  it("lit le seuil réglé sur l'article, ignore 0 et les valeurs invalides", () => {
    expect(thresholdOf({ alertThreshold: 15 })).toBe(15);
    expect(thresholdOf({ alertThreshold: 0 })).toBeNull();
    expect(thresholdOf({ alertThreshold: "abc" })).toBeNull();
    expect(thresholdOf(null)).toBeNull();
  });
  it("alerte quand la quantité est inférieure ou égale au seuil, rupture à 0", () => {
    expect(stockLevel(rows[0]!)).toBe("ok");
    expect(stockLevel({ ...rows[0]!, quantity: 20 })).toBe("low");
    expect(stockLevel(rows[1]!)).toBe("low");
    expect(stockLevel(rows[2]!)).toBe("out");
    expect(stockLevel(rows[3]!)).toBe("ok");
  });
  it("liste les ruptures d'abord, et jamais un article sans seuil", () => {
    expect(lowStock(rows).map((r) => r.id)).toEqual(["3", "2"]);
  });
});

describe("recherche sur la fiche complète", () => {
  const r = [{ id: "9", name: "Carrelage 60x60", category: "Finitions", quantity: 12, notes: "grès cérame gris anthracite", details: { reference: "AUB-6060-GA", brand: "Aubade", lastSupplier: "Point P", location: "Dépôt allée 3", barcode: "3760001234567" } }];
  it("trouve par référence, marque, fournisseur, emplacement, code-barres ou notes", () => {
    for (const q of ["aub-6060", "aubade", "point p", "allée 3", "3760001234567", "anthracite", "carrelage aubade"]) expect(filterStock(r, q).length, q).toBe(1);
    expect(filterStock(r, "cedeo").length).toBe(0);
  });
});
