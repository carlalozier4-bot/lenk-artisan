export const DGD = { marche: 28987.5, avenants: 4840, acomptePct: 0.3, situations: 15000, rgPct: 0.05, tva: 0.1, echeanceRG: "2027-10-15" };
const r2 = (n: number) => Math.round(n * 100) / 100;
export function computeDGD(d: typeof DGD) {
  const total = d.marche + d.avenants;
  const acompte = r2(d.marche * d.acomptePct);
  const rg = r2(total * d.rgPct);
  const soldeHT = r2(total - acompte - d.situations - rg);
  return { total, acompte, rg, soldeHT, soldeTTC: r2(soldeHT * (1 + d.tva)), rgTTC: r2(rg * (1 + d.tva)) };
}
