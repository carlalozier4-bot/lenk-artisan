import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { pdfSafe, wrapText } from "./documents";

export type Col = { key: string; label: string; w: number; align?: "right" };
export type Cell = string | number | null | undefined;

const GREEN = rgb(0.09, 0.4, 0.25), SOFT = rgb(0.95, 0.97, 0.95), INK = rgb(0.13, 0.15, 0.14), GREY = rgb(0.42, 0.45, 0.43), LINE = rgb(0.85, 0.87, 0.85), RED = rgb(0.75, 0.15, 0.1), AMBER = rgb(0.85, 0.5, 0.05), WHITE = rgb(1, 1, 1);

/** Mise en page de documents PDF structurés : bandeau, sections, tableaux à lignes zébrées, cartes de chiffres, pied de page. */
export class PackDoc {
  pdf!: PDFDocument; font!: PDFFont; bold!: PDFFont; page!: PDFPage; y = 0; n = 0; sec = 0;
  readonly W: number; readonly H: number; readonly M = 40;
  private ok!: Set<number>;
  constructor(private footerText: string, landscape = false) { this.W = landscape ? 842 : 595; this.H = landscape ? 595 : 842; }
  static async create(footerText: string, landscape = false) { const d = new PackDoc(footerText, landscape); d.pdf = await PDFDocument.create(); d.font = await d.pdf.embedFont(StandardFonts.Helvetica); d.bold = await d.pdf.embedFont(StandardFonts.HelveticaBold); d.ok = new Set(d.font.getCharacterSet()); d.newPage(); return d; }
  get cw() { return this.W - 2 * this.M; }
  safe(t: unknown) { return pdfSafe(String(t ?? ""), this.ok); }
  newPage() { this.page = this.pdf.addPage([this.W, this.H]); this.n++; this.y = this.H - this.M; this.page.drawText(this.safe(`${this.footerText} - page ${this.n}`), { x: this.M, y: 20, size: 8, font: this.font, color: GREY }); }
  need(h: number) { if (this.y - h < 40) this.newPage(); }
  gap(h = 10) { this.y -= h; }
  lines(t: string, size: number, f: PDFFont, width: number) { return wrapText(this.safe(t), width, (s) => f.widthOfTextAtSize(s, size)); }
  /** Bandeau de titre en haut de la première page. */
  banner(title: string, sub: string) {
    this.page.drawRectangle({ x: 0, y: this.H - 92, width: this.W, height: 92, color: GREEN });
    this.page.drawText(this.safe(title), { x: this.M, y: this.H - 46, size: 22, font: this.bold, color: WHITE });
    this.page.drawText(this.safe(sub), { x: this.M, y: this.H - 68, size: 10.5, font: this.font, color: rgb(0.85, 0.93, 0.88) });
    this.y = this.H - 92 - 22;
  }
  section(title: string) {
    this.need(48); this.gap(10); this.sec++;
    this.page.drawRectangle({ x: this.M, y: this.y - 18, width: 22, height: 22, color: GREEN });
    const num = String(this.sec); this.page.drawText(num, { x: this.M + 11 - this.bold.widthOfTextAtSize(num, 11) / 2, y: this.y - 12, size: 11, font: this.bold, color: WHITE });
    this.page.drawText(this.safe(title), { x: this.M + 32, y: this.y - 13, size: 13.5, font: this.bold, color: INK });
    this.y -= 30;
  }
  paragraph(t: string, size = 9.5, color = INK) { for (const l of this.lines(t, size, this.font, this.cw)) { this.need(size + 6); this.page.drawText(l, { x: this.M, y: this.y - size, size, font: this.font, color }); this.y -= size + 4.5; } this.gap(4); }
  /** Cartes de chiffres clés (3 ou 4 par ligne). */
  cards(items: { label: string; value: string; sub?: string; tone?: "ok" | "bad" }[]) {
    const gap = 10, w = (this.cw - gap * (items.length - 1)) / items.length, h = 64; this.need(h + 8);
    items.forEach((c, i) => {
      const x = this.M + i * (w + gap);
      this.page.drawRectangle({ x, y: this.y - h, width: w, height: h, color: SOFT, borderColor: LINE, borderWidth: 0.8 });
      this.page.drawRectangle({ x, y: this.y - h, width: 3, height: h, color: c.tone === "bad" ? RED : GREEN });
      this.lines(c.label, 8, this.font, w - 18).slice(0, 2).forEach((l, k) => this.page.drawText(l, { x: x + 10, y: this.y - 14 - k * 10, size: 8, font: this.font, color: GREY }));
      let size = 15; while (size > 9 && this.bold.widthOfTextAtSize(this.safe(c.value), size) > w - 18) size -= 1;
      this.page.drawText(this.safe(c.value), { x: x + 10, y: this.y - 44, size, font: this.bold, color: c.tone === "bad" ? RED : INK });
      if (c.sub) this.page.drawText(this.safe(c.sub), { x: x + 10, y: this.y - 58, size: 7.5, font: this.font, color: GREY });
    });
    this.y -= h + 12;
  }
  /** Tableau étiquette / valeur à lignes zébrées. */
  kv(rows: [string, string][], bad: (i: number) => boolean = () => false) {
    rows.forEach(([k, v], i) => {
      const vw = Math.min(this.cw * 0.5, this.bold.widthOfTextAtSize(this.safe(v), 10) + 8);
      const kl = this.lines(k, 9.5, this.font, this.cw - vw - 28), vl = this.lines(v, 10, this.bold, vw);
      const h = Math.max(kl.length, vl.length) * 12.5 + 8; this.need(h);
      if (i % 2 === 0) this.page.drawRectangle({ x: this.M, y: this.y - h, width: this.cw, height: h, color: SOFT });
      kl.forEach((l, j) => this.page.drawText(l, { x: this.M + 10, y: this.y - 14 - j * 12.5, size: 9.5, font: this.font, color: GREY }));
      vl.forEach((l, j) => this.page.drawText(l, { x: this.W - this.M - 10 - this.bold.widthOfTextAtSize(l, 10), y: this.y - 14 - j * 12.5, size: 10, font: this.bold, color: bad(i) ? RED : INK }));
      this.y -= h;
    });
    this.gap(8);
  }
  /** Tableau à colonnes, en-tête répété à chaque page, retour à la ligne dans les cellules, ligne de total facultative. */
  table(cols: Col[], rows: Record<string, Cell>[], opts: { total?: Record<string, Cell>; empty?: string; fs?: number } = {}) {
    const fs = opts.fs ?? 8.5, sum = cols.reduce((s, c) => s + c.w, 0), k = this.cw / sum, ws = cols.map((c) => c.w * k);
    const header = () => {
      this.need(30); this.page.drawRectangle({ x: this.M, y: this.y - 20, width: this.cw, height: 20, color: GREEN });
      let x = this.M; cols.forEach((c, i) => { const t = this.safe(c.label); this.page.drawText(t, { x: c.align === "right" ? x + ws[i]! - 6 - this.bold.widthOfTextAtSize(t, fs) : x + 6, y: this.y - 14, size: fs, font: this.bold, color: WHITE }); x += ws[i]!; }); this.y -= 20;
    };
    header();
    if (!rows.length) { this.page.drawText(this.safe(opts.empty ?? "Aucune ligne sur cette période."), { x: this.M + 6, y: this.y - 16, size: 9, font: this.font, color: GREY }); this.y -= 26; return; }
    const draw = (r: Record<string, Cell>, i: number, f: PDFFont) => {
      const cells = cols.map((c, j) => this.lines(String(r[c.key] ?? ""), fs, f, ws[j]! - 12));
      const h = Math.max(...cells.map((l) => Math.max(l.length, 1))) * (fs + 3) + 8;
      if (this.y - h < 40) { this.newPage(); header(); }
      if (i % 2 === 0) this.page.drawRectangle({ x: this.M, y: this.y - h, width: this.cw, height: h, color: SOFT });
      let x = this.M; cells.forEach((ls, j) => { ls.forEach((l, m) => this.page.drawText(l, { x: cols[j]!.align === "right" ? x + ws[j]! - 6 - f.widthOfTextAtSize(l, fs) : x + 6, y: this.y - 6 - fs - m * (fs + 3) + 2, size: fs, font: f, color: INK })); x += ws[j]!; });
      this.y -= h;
    };
    rows.forEach((r, i) => draw(r, i, this.font));
    if (opts.total) { this.page.drawLine({ start: { x: this.M, y: this.y }, end: { x: this.W - this.M, y: this.y }, thickness: 1, color: GREEN }); draw(opts.total, 1, this.bold); }
    this.gap(8);
  }
  /** Tableau des contrôles avec pastille de statut colorée. */
  checks(items: { label: string; ok: boolean; detail: string }[]) {
    items.forEach((c, i) => {
      const ll = this.lines(c.label, 9.5, this.bold, this.cw - 96), dl = this.lines(c.detail, 8.5, this.font, this.cw - 96), h = (ll.length * 12.5 + dl.length * 11) + 14; this.need(h);
      if (i % 2 === 0) this.page.drawRectangle({ x: this.M, y: this.y - h, width: this.cw, height: h, color: SOFT });
      this.page.drawRectangle({ x: this.M + 8, y: this.y - 20, width: 58, height: 16, color: c.ok ? GREEN : RED });
      const t = c.ok ? "CONFORME" : "A VERIFIER"; this.page.drawText(t, { x: this.M + 37 - this.bold.widthOfTextAtSize(t, 7.5) / 2, y: this.y - 15, size: 7.5, font: this.bold, color: WHITE });
      ll.forEach((l, j) => this.page.drawText(l, { x: this.M + 78, y: this.y - 15 - j * 12.5, size: 9.5, font: this.bold, color: INK }));
      dl.forEach((l, j) => this.page.drawText(l, { x: this.M + 78, y: this.y - 15 - ll.length * 12.5 - j * 11 + 1, size: 8.5, font: this.font, color: c.ok ? GREY : AMBER }));
      this.y -= h;
    });
    this.gap(8);
  }
  save() { return this.pdf.save(); }
}

/** PDF simple : titre + tableau (journal bancaire, relevés, factures, dépenses…). */
export async function tablePdf(o: { title: string; sub: string; footer: string; cols: Col[]; rows: Record<string, Cell>[]; total?: Record<string, Cell>; landscape?: boolean; empty?: string }) {
  const d = await PackDoc.create(o.footer, o.landscape ?? true);
  d.page.drawText(d.safe(o.title), { x: d.M, y: d.y - 16, size: 16, font: d.bold, color: GREEN }); d.y -= 26;
  d.paragraph(o.sub, 9, GREY);
  d.table(o.cols, o.rows, { ...(o.total ? { total: o.total } : {}), ...(o.empty ? { empty: o.empty } : {}) });
  return d.save();
}
