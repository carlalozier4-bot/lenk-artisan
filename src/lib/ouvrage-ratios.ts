import type { Ouvrage } from "./ouvrages-catalog";

export type RatioTone = "good" | "watch" | "bad" | "none";
export type OuvrageRatios = {
  materials: number | null; materialsTone: RatioTone;
  labour: number | null;
  margin: number | null; marginTone: RatioTone;
};

/** Mêmes seuils que le tableau de bord : matériaux < 25 % du prix (à surveiller < 35 %), marge > 35 % (à surveiller > 20 %). */
export function ouvrageRatios(o: Pick<Ouvrage, "unitPrice" | "labourHours" | "materialCost">, hourlyCost: number): OuvrageRatios {
  if (!(o.unitPrice > 0)) return { materials: null, materialsTone: "none", labour: null, margin: null, marginTone: "none" };
  const materials = o.materialCost / o.unitPrice;
  const labour = (o.labourHours * Math.max(0, hourlyCost)) / o.unitPrice;
  const margin = 1 - materials - labour;
  return {
    materials, materialsTone: materials < 0.25 ? "good" : materials < 0.35 ? "watch" : "bad",
    labour,
    margin, marginTone: margin > 0.35 ? "good" : margin > 0.2 ? "watch" : "bad",
  };
}

/** Note enregistrée quand un ouvrage du catalogue est copié dans « Mes ouvrages ». */
export function ouvrageNote(o: Pick<Ouvrage, "unit" | "labourHours" | "materialCost" | "vatRate">) {
  return `Unité : ${o.unit} · ${o.labourHours} h de main-d'œuvre par unité · matériaux ${o.materialCost} € HT par unité · TVA ${o.vatRate} %`;
}
