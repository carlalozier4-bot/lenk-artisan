const eurF = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const eur0F = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
export const eur = (n: number) => eurF.format(n);
export const eur0 = (n: number) => eur0F.format(n);
export const pct = (n: number, d = 0) => `${(n * 100).toFixed(d).replace(".", ",")} %`;
export const num = (n: number, d = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d });
export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
export const fdate = (d: string) => new Date(d).toLocaleDateString("fr-FR");
