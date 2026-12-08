import { describe, expect, it } from "vitest";
import { demoFeed } from "@/lib/catalog-demo";
import { eventId, isPrestige, priceChange, sameProperty } from "@/lib/catalog";

const bien = (id: string) => id.split("-")[1];

describe("catalogue : regroupement des doublons", () => {
  it("regroupe les annonces d'un même bien (empreinte + surface à ±2 m²), sans mélanger deux biens", () => {
    const clusters: { src: Set<string>; l: ReturnType<typeof demoFeed>[number] }[] = [];
    for (const l of demoFeed(1)) {
      const c = clusters.find((x) => sameProperty(x.l, l));
      if (c) c.src.add(bien(l.externalId)!);
      else clusters.push({ src: new Set([bien(l.externalId)!]), l });
    }
    const biens = new Set(demoFeed(1).map((l) => bien(l.externalId)));
    expect(clusters.length).toBe(biens.size);
    expect(clusters.every((c) => c.src.size === 1)).toBe(true);
  });

  it("le tour 2 apporte des baisses de prix et des retraits, rejouer un tour donne les mêmes événements", () => {
    const t1 = demoFeed(1),
      t2 = demoFeed(2);
    expect(t2.some((l) => l.expired)).toBe(true);
    const p1 = new Map(t1.map((l) => [l.externalId, l.price]));
    expect(t2.some((l) => p1.has(l.externalId) && p1.get(l.externalId) !== l.price)).toBe(true);
    expect(demoFeed(2).map(eventId)).toEqual(t2.map(eventId));
  });

  it("calcule prestige et variation de prix", () => {
    expect(isPrestige("achat", 1_600_000)).toBe(true);
    expect(isPrestige("location", 4_999)).toBe(false);
    expect(priceChange(300000, 285000)).toBe(-5);
    expect(priceChange(1000, 1000)).toBe(0);
  });
});
