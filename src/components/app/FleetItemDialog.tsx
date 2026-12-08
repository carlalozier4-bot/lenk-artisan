import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Search } from "lucide-react";
import { saveBusiness } from "@/lib/btp.functions";
import { addManualEntry } from "@/lib/ledger.functions";
import { PAYMENT_MODES, MODE_LABEL } from "@/lib/ledger";
import { supabase } from "@/integrations/supabase/client";
import { KIND_LABEL, catalogName, searchCatalog, type CatalogEntry, type FleetKind } from "@/lib/fleet-catalog";
import { analyse, rentalRatio12 } from "@/lib/fleet-roi";
import { invoicesOf, num, roiInput, text, type FleetItem, type FleetTable, type RentalInvoice } from "@/lib/fleet";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Kpi, KpiGrid, Status } from "./ui";

const todayParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const fr = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR") : "—");
const years = (y: number | null) => (y === null ? "—" : y < 1 ? `${Math.round(y * 12)} mois` : `${String(y).replace(".", ",")} ans`);
function F({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) { return <div className={wide ? "sm:col-span-2" : ""}><Label>{label}</Label>{children}</div>; }
const BUCKET = "company-documents";

/** Fiche d'un véhicule, engin ou matériel (parc propre ou loué), avec rentabilité et factures de location. */
export function FleetItemDialog({ company, item, table, kind, mode, onClose }: { company: Company; item: FleetItem | null; table: FleetTable; kind: FleetKind; mode: "owned" | "rented"; onClose: () => void }) {
  const save = useServerFn(saveBusiness), addLedger = useServerFn(addManualEntry), qc = useQueryClient();
  const [current, setCurrent] = useState<FleetItem | null>(item);
  const d = current?.d ?? {}, today = todayParis();
  const [q, setQ] = useState(""), [pick, setPick] = useState<CatalogEntry | null>(null);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [tab, setTab] = useState("fiche");
  const [ownership, setOwnership] = useState(text(d["ownership"]) || "societe");
  const results = useMemo(() => searchCatalog(q, kind), [q, kind]);
  const formRef = useRef<HTMLFormElement>(null);
  const [invBusy, setInvBusy] = useState(false), [confirmPath, setConfirmPath] = useState("");

  const v = (k: string, fallback = "") => text(d[k]) || fallback;
  function fillFrom(c: CatalogEntry) {
    setPick(c); setQ("");
    const f = formRef.current; if (!f) return;
    const set = (name: string, val: string) => { const el = f.elements.namedItem(name) as HTMLInputElement | null; if (el) el.value = val; };
    set("name", catalogName(c)); set("brand", c.brand); set("model", c.model); set("category", c.category); set("license", c.license);
  }
  async function persist(extra: Record<string, unknown>, base: { name: string; amount: number; notes: string; dueDate: string | null; category: string }) {
    const merged = { ...(current?.d ?? {}), ...extra };
    const rowIn = Object.fromEntries(Object.entries(merged).filter(([, val]) => ["string", "number", "boolean"].includes(typeof val))) as Record<string, string | number | boolean>;
    const saved = await save({ data: { table, companyId: company.id, ...(current ? { id: current.row.id } : {}), name: base.name, amount: base.amount, notes: base.notes, dueDate: base.dueDate, category: base.category, details: rowIn } as never });
    await qc.invalidateQueries({ queryKey: ["business", company.id, table] });
    const row = saved as FleetItem["row"];
    setCurrent({ table, row, kind, mode, d: merged });
    return row;
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const f = new FormData(e.currentTarget), t = (k: string) => String(f.get(k) ?? "").trim();
    try {
      const details: Record<string, unknown> = {
        kind, mode, brand: t("brand"), model: t("model"), license: t("license"), year: t("year"), serial: t("serial"), plate: t("plate").toUpperCase(),
        mileage: num(t("mileage")), hours: num(t("hours")), energy: t("energy"), cv: num(t("cv")), ownership: t("ownership") || "societe", costPerKm: num(t("costPerKm")),
        ...(mode === "owned" ? {
          purchaseOn: t("purchaseOn"), years: num(t("years")), daysPerYear: num(t("daysPerYear")), dailyRental: num(t("dailyRental")),
          annualCosts: num(t("annualCosts")), annualBenefit: num(t("annualBenefit")), resaleNow: t("resaleNow"), depreciation: t("depreciation"),
        } : { supplier: t("supplier"), start: t("start"), end: t("end"), dailyRental: num(t("dailyRental")), daysPerYear: num(t("daysPerYear")) }),
      };
      const name = t("name");
      if (!name) throw new Error("Donnez un nom à la fiche (ou choisissez un modèle dans le catalogue).");
      await persist(details, { name, amount: num(t("amount")), notes: t("notes"), dueDate: t("nextCheck") || null, category: t("category") });
      setNotice("Fiche enregistrée.");
    } catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible"); }
    finally { setBusy(false); }
  }

  // --- Factures de location ---
  const invoices = current ? invoicesOf(current.d) : [];
  async function writeInvoices(list: RentalInvoice[]) {
    if (!current) return;
    const r = current.row;
    await persist({ invoices: JSON.stringify(list) }, { name: r.name, amount: num(r.amount_ht), notes: text(r.notes), dueDate: text(r["due_date"]) || null, category: text(r.category) });
  }
  async function addInvoice(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!current) return; setInvBusy(true); setError("");
    const form = e.currentTarget, f = new FormData(form), file = f.get("file");
    try {
      if (!(file instanceof File) || !file.size) throw new Error("Choisissez le fichier de la facture (PDF, PNG ou JPEG).");
      if (file.size > 4_200_000) throw new Error("Fichier trop lourd : 4 Mo maximum.");
      if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Format non pris en charge : PDF, PNG, JPEG ou WebP.");
      const safe = file.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
      const path = `${company.id}/locations/${current.row.id}/${crypto.randomUUID()}-${safe}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
      if (up.error) throw new Error("Fichier non envoyé : " + up.error.message);
      const entry: RentalInvoice = { path, name: file.name, number: String(f.get("number") ?? "").trim(), date: String(f.get("date") ?? ""), amountHt: num(f.get("amountHt")) };
      try { await writeInvoices([...invoices, entry]); }
      catch (err) { await supabase.storage.from(BUCKET).remove([path]); throw err; }
      let ledgerMsg = "";
      if (f.get("ledger") === "on") {
        const ttc = num(f.get("amountTtc")), dt = entry.date || todayParis();
        try {
          if (!(ttc > 0)) throw new Error("Indiquez le montant TTC pour l’inscrire au registre.");
          await addLedger({ data: { companyId: company.id, kind: "achat", bookedOn: dt > todayParis() ? todayParis() : dt, label: `Location ${current.row.name}${entry.number ? ` · facture ${entry.number}` : ""}`.slice(0, 300), counterparty: text(current.d["supplier"]), amountTtc: ttc, paymentMode: String(f.get("mode") || "virement") as never, reference: entry.number } });
          await qc.invalidateQueries({ queryKey: ["ledger", company.id] });
          ledgerMsg = " Inscrite au registre des achats.";
        } catch (err) { ledgerMsg = ` Facture ajoutée, mais non inscrite au registre : ${err instanceof Error ? err.message : "erreur"}`; }
      }
      form.reset(); setNotice(`Facture de location ajoutée.${ledgerMsg}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Ajout impossible"); }
    finally { setInvBusy(false); }
  }
  async function download(inv: RentalInvoice) {
    setError("");
    const r = await supabase.storage.from(BUCKET).createSignedUrl(inv.path, 300, { download: inv.name });
    if (r.error || !r.data) { setError("Téléchargement impossible : " + (r.error?.message ?? "lien indisponible")); return; }
    window.open(r.data.signedUrl, "_blank", "noopener");
  }
  async function removeInvoice(inv: RentalInvoice) {
    if (confirmPath !== inv.path) { setConfirmPath(inv.path); return; }
    setInvBusy(true); setError("");
    try {
      await writeInvoices(invoices.filter((i) => i.path !== inv.path));
      await supabase.storage.from(BUCKET).remove([inv.path]);
      setConfirmPath(""); setNotice("Facture retirée.");
    } catch (err) { setError(err instanceof Error ? err.message : "Suppression impossible"); }
    finally { setInvBusy(false); }
  }

  const roi = current && mode === "owned" ? analyse(roiInput(current), today) : null;
  const ratio = current ? rentalRatio12({ dailyRental: num(d["dailyRental"]), daysPerYear: num(d["daysPerYear"]), price: num(current.row.amount_ht), annualCosts: num(d["annualCosts"]) }) : null;
  const noun = KIND_LABEL[kind];

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[94dvh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{current ? current.row.name : `Nouveau ${noun.toLowerCase()}`} · {mode === "owned" ? "Parc propre" : "Location"}</DialogTitle>
          <DialogDescription>{current ? [text(d["plate"]), [text(d["brand"]), text(d["model"])].filter(Boolean).join(" ")].filter(Boolean).join(" · ") : "Cherchez le modèle dans la base BTP pour pré-remplir la fiche, ou saisissez-la à la main."}</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-3"><TabsTrigger value="fiche">Fiche</TabsTrigger>{mode === "owned" && <TabsTrigger value="roi" disabled={!current}>Rentabilité & revente</TabsTrigger>}{mode === "rented" && <TabsTrigger value="invoices" disabled={!current}>Factures de location{invoices.length ? ` (${invoices.length})` : ""}</TabsTrigger>}</TabsList>

          <TabsContent value="fiche">
            <div className="mb-4 rounded-md border p-3">
              <Label htmlFor="catalog-q" className="flex items-center gap-2"><Search className="size-4" />Rechercher dans la base BTP ({noun.toLowerCase()}s)</Label>
              <Input id="catalog-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === "vehicule" ? "Renault Master, Hilux, Atego…" : kind === "engin" ? "mini-pelle Kubota, Manitou, nacelle…" : "Hilti, groupe électrogène, plaque vibrante…"} autoComplete="off" />
              {q.trim() && (results.length ? (
                <ul className="mt-2 max-h-56 divide-y overflow-y-auto rounded-md border text-sm">
                  {results.map((c) => <li key={`${c.brand}${c.model}${c.category}`}><button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted" onClick={() => fillFrom(c)}><span><strong>{catalogName(c)}</strong><span className="block text-xs text-muted-foreground">{c.category}</span></span><span className="text-xs text-muted-foreground">{c.license}</span></button></li>)}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">Aucun modèle trouvé : saisissez la fiche à la main ci-dessous.</p>)}
              {pick && <p className="mt-2 text-xs text-muted-foreground">Pré-rempli depuis la base : marque, modèle, catégorie et permis. Vérifiez PTAC, puissance et exigences sur la carte grise ou la fiche constructeur.</p>}
            </div>
            <form ref={formRef} key={current?.row.id ?? "new"} className="space-y-3" onSubmit={submit}>
              <fieldset className="rounded-md border p-3"><legend className="px-1 text-sm font-medium">Identification</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <F label={`Nom de la fiche *`}><Input name="name" required defaultValue={current?.row.name ?? ""} /></F>
                  <F label="Catégorie"><Input name="category" defaultValue={text(current?.row.category)} /></F>
                  <F label="Marque"><Input name="brand" defaultValue={v("brand")} /></F>
                  <F label="Modèle"><Input name="model" defaultValue={v("model")} /></F>
                  {kind === "vehicule" ? <>
                    <F label="Immatriculation"><Input name="plate" placeholder="AB-123-CD" defaultValue={v("plate")} /></F>
                    <F label="Mise en circulation (année)"><Input name="year" inputMode="numeric" maxLength={4} defaultValue={v("year")} /></F>
                    <F label="Kilométrage actuel"><Input name="mileage" type="number" min="0" defaultValue={v("mileage", "0")} /></F>
                    <F label="Énergie"><select name="energy" className="native-select w-full" defaultValue={v("energy", "diesel")}><option value="diesel">Diesel</option><option value="essence">Essence</option><option value="hybride">Hybride</option><option value="electrique">Électrique</option><option value="hydrogene">Hydrogène</option><option value="gnv">GNV / GPL</option></select></F>
                    <F label="Puissance fiscale (CV)"><Input name="cv" type="number" min="0" max="60" defaultValue={v("cv", "0")} /></F>
                    <F label="Permis requis"><Input name="license" defaultValue={v("license")} /></F>
                  </> : <>
                    <F label="N° de série"><Input name="serial" defaultValue={v("serial")} /></F>
                    <F label="Année"><Input name="year" inputMode="numeric" maxLength={4} defaultValue={v("year")} /></F>
                    {kind === "engin" && <F label="Heures moteur"><Input name="hours" type="number" min="0" step="0.1" defaultValue={v("hours", "0")} /></F>}
                    <F label="Permis / CACES requis" wide><Input name="license" defaultValue={v("license")} /></F>
                  </>}
                  <F label={kind === "vehicule" ? "Prochain contrôle technique" : "Prochaine vérification (VGP)"}><Input name="nextCheck" type="date" defaultValue={text(current?.row["due_date"]).slice(0, 10)} /></F>
                </div>
              </fieldset>

              {kind === "vehicule" && (
                <fieldset className="rounded-md border p-3"><legend className="px-1 text-sm font-medium">Frais kilométriques</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <F label="Usage"><select name="ownership" className="native-select w-full" value={ownership} onChange={(e) => setOwnership(e.target.value)}><option value="societe">Véhicule de la société (frais réels)</option><option value="personnel">Véhicule personnel (barème fiscal)</option></select></F>
                    {ownership === "societe" ? <F label="Coût réel au km (€)"><Input name="costPerKm" type="number" min="0" step="0.001" defaultValue={v("costPerKm", "0")} /></F> : <p className="self-end text-xs text-muted-foreground">Barème fiscal 2026 appliqué au cumul annuel de km, selon la puissance fiscale et l’énergie (+ 20 % si électrique).</p>}
                  </div>
                </fieldset>
              )}

              {mode === "owned" ? (
                <fieldset className="rounded-md border p-3"><legend className="px-1 text-sm font-medium">Achat et rentabilité</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <F label="Prix d’acquisition HT (€)"><Input name="amount" type="number" min="0" step="0.01" defaultValue={current?.row.amount_ht ?? 0} /></F>
                    <F label="Date d’achat"><Input name="purchaseOn" type="date" max={today} defaultValue={v("purchaseOn")} /></F>
                    <F label="Durée d’amortissement (années)"><Input name="years" type="number" min="0" max="40" defaultValue={v("years", "0")} /></F>
                    <F label="Valeur de revente estimée aujourd’hui (€)"><Input name="resaleNow" type="number" min="0" step="0.01" placeholder="Annonces comparables, cote…" defaultValue={v("resaleNow")} /></F>
                    <F label="Équivalent location (€ HT par jour)"><Input name="dailyRental" type="number" min="0" step="0.01" defaultValue={v("dailyRental", "0")} /></F>
                    <F label="Jours d’utilisation par an"><Input name="daysPerYear" type="number" min="0" max="366" defaultValue={v("daysPerYear", "0")} /></F>
                    <F label="Frais annuels : assurance, entretien, carburant (€)"><Input name="annualCosts" type="number" min="0" step="0.01" defaultValue={v("annualCosts", "0")} /></F>
                    <F label="Économie ou revenu annuel (€)"><Input name="annualBenefit" type="number" min="0" step="0.01" placeholder="Location évitée, ou facturé au client" defaultValue={v("annualBenefit", "0")} /></F>
                    <F label="Perte de valeur sur le marché (% par an)"><Input name="depreciation" type="number" min="0" max="60" step="0.5" placeholder="15" defaultValue={v("depreciation")} /></F>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">« Économie ou revenu annuel » = ce que le matériel vous fait gagner par an : la location que vous n’avez plus à payer, ou ce que vous facturez grâce à lui. Hypothèses à vous : le résultat est une simulation, pas une cote.</p>
                </fieldset>
              ) : (
                <fieldset className="rounded-md border p-3"><legend className="px-1 text-sm font-medium">Location</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <F label="Loueur"><Input name="supplier" placeholder="Kiloutou, Loxam, Hertz…" defaultValue={v("supplier")} /></F>
                    <F label="Coût de location HT (€, total de la période)"><Input name="amount" type="number" min="0" step="0.01" defaultValue={current?.row.amount_ht ?? 0} /></F>
                    <F label="Début"><Input name="start" type="date" defaultValue={v("start")} /></F>
                    <F label="Fin"><Input name="end" type="date" defaultValue={v("end")} /></F>
                    <F label="Tarif journalier HT (€)"><Input name="dailyRental" type="number" min="0" step="0.01" defaultValue={v("dailyRental", "0")} /></F>
                    <F label="Jours de location prévus par an"><Input name="daysPerYear" type="number" min="0" max="366" defaultValue={v("daysPerYear", "0")} /></F>
                  </div>
                </fieldset>
              )}
              <F label="Notes" wide><Input name="notes" defaultValue={text(current?.row.notes)} /></F>
              {error && tab === "fiche" && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {notice && tab === "fiche" && <p role="status" className="text-sm text-success">{notice}</p>}
              <div className="flex gap-2"><Button disabled={busy}>{current ? "Enregistrer la fiche" : "Créer la fiche"}</Button><Button type="button" variant="outline" onClick={onClose}>Fermer</Button></div>
            </form>
          </TabsContent>

          {mode === "owned" && current && roi && (
            <TabsContent value="roi" className="space-y-4">
              <KpiGrid>
                <Kpi label="Économie nette par an" value={eur(roi.netPerYear)} />
                <Kpi label="Déjà rentabilisé" value={`${String(roi.paidBackPct).replace(".", ",")} %`} />
                <Kpi label="Rentabilisé le" value={roi.paybackDate ? fr(roi.paybackDate) : "Non rentabilisé"} />
              </KpiGrid>
              {!text(current.d["purchaseOn"]) && <p role="status" className="text-sm text-amber-700">Renseignez la date d’achat pour dater le retour sur investissement.</p>}
              {roi.netPerYear <= 0 && <p role="status" className="rounded-md border p-3 text-sm">Avec ces chiffres, le matériel ne rapporte rien par an (économie ou revenu inférieur aux frais) : il n’est jamais rentabilisé. Complétez « Économie ou revenu annuel » et « Frais annuels » dans la fiche.</p>}
              {roi.paybackYears !== null && <p className="text-sm">Au rythme de {eur(roi.netPerYear)} par an, l’achat de {eur(num(current.row.amount_ht))} est rentabilisé en <strong>{years(roi.paybackYears)}</strong>{roi.paybackDate ? <> (soit le <strong>{fr(roi.paybackDate)}</strong>)</> : null}.</p>}
              <div className="rounded-md border p-3 text-sm">
                <h3 className="mb-2 font-semibold">Quand le revendre sans perdre d’argent ?</h3>
                <p className="mb-2 text-muted-foreground">Gain total = gains cumulés + prix de revente − prix d’achat, avec une valeur de revente qui baisse de {String(text(current.d["depreciation"]) || 15).replace(".", ",")} % par an{text(current.d["resaleNow"]) ? " à partir de votre estimation actuelle" : " depuis le prix d’achat"}.</p>
                {roi.breakEvenSaleYears === null ? <p>Aucune date de revente ne couvre l’investissement dans les 15 ans avec ces hypothèses.</p> : (
                  <ul className="list-disc space-y-1 pl-5">
                    <li>À revendre sans perte globale : à partir de <strong>{years(roi.breakEvenSaleYears)}</strong> après l’achat{roi.breakEvenSaleDate ? <> (<strong>{fr(roi.breakEvenSaleDate)}</strong>)</> : null}.</li>
                    <li>Moment où le gain total est maximal : <strong>{years(roi.bestSaleYears)}</strong> après l’achat{roi.bestSaleDate ? <> (<strong>{fr(roi.bestSaleDate)}</strong>)</> : null}, pour un gain d’environ <strong>{eur(roi.bestGain ?? 0)}</strong>. Au-delà, le matériel perd de la valeur plus vite qu’il ne rapporte.</li>
                    {roi.gainIfSoldToday !== null && <li>Si vous le revendiez aujourd’hui : gain total d’environ <strong>{eur(roi.gainIfSoldToday)}</strong>{roi.gainIfSoldToday < 0 ? " (perte : attendez ou gardez-le)" : ""}.</li>}
                  </ul>
                )}
                <p className="mt-2 text-xs text-muted-foreground">Estimation à partir de vos hypothèses (économie annuelle, frais, dépréciation) : elle n’intègre ni la fiscalité de la plus-value professionnelle, ni l’état réel du matériel.</p>
              </div>
              {ratio && num(current.d["dailyRental"]) > 0 && (
                <div className="rounded-md border p-3 text-sm">
                  <h3 className="mb-2 font-semibold">Acheter ou louer : ratio sur 12 mois</h3>
                  <p>Louer {num(current.d["daysPerYear"])} jours par an à {eur(num(current.d["dailyRental"]))} coûte <strong>{eur(ratio.rentalPerYear)}</strong> ; acheter (prix payé en entier + frais de l’année) coûte <strong>{eur(ratio.ownershipPerYear)}</strong> sur ces 12 mois. Ratio location ÷ achat : <strong>{ratio.ratio === null ? "—" : String(ratio.ratio).replace(".", ",")}</strong> {ratio.ratio !== null && (ratio.ratio >= 1 ? <Status tone="success">Acheté dès la 1re année</Status> : <Status tone="warning">Location moins chère sur 12 mois</Status>)}</p>
                  {ratio.thresholdDays !== null && <p className="mt-1 text-muted-foreground">Seuil : à partir de {ratio.thresholdDays} jours d’utilisation par an, l’achat est remboursé en 12 mois par rapport à la location.</p>}
                </div>
              )}
            </TabsContent>
          )}

          {mode === "rented" && current && (
            <TabsContent value="invoices" className="space-y-4">
              {ratio && num(d["dailyRental"]) > 0 && <p className="rounded-md border p-3 text-sm">Coût de location sur 12 mois à ce rythme : <strong>{eur(ratio.rentalPerYear)}</strong> ({num(d["daysPerYear"])} jours × {eur(num(d["dailyRental"]))}).</p>}
              {invoices.length === 0 ? <p className="text-sm text-muted-foreground">Aucune facture de location rattachée à cette fiche.</p> : (
                <ul className="divide-y rounded-md border text-sm">
                  {invoices.map((inv) => (
                    <li key={inv.path} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span><strong>{inv.number || inv.name}</strong><span className="block text-xs text-muted-foreground">{inv.date ? fr(inv.date) : "Date non renseignée"} · {inv.amountHt ? eur(inv.amountHt) + " HT" : "Montant non renseigné"} · {inv.name}</span></span>
                      <span className="flex gap-2"><Button size="sm" variant="outline" onClick={() => void download(inv)}><Download />Télécharger</Button><Button size="sm" variant={confirmPath === inv.path ? "destructive" : "outline"} disabled={invBusy} onClick={() => void removeInvoice(inv)}>{confirmPath === inv.path ? "Confirmer le retrait" : "Retirer"}</Button></span>
                    </li>
                  ))}
                </ul>
              )}
              <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={addInvoice}>
                <h3 className="font-semibold sm:col-span-2">Ajouter la facture de location</h3>
                <F label="N° de facture"><Input name="number" maxLength={60} /></F>
                <F label="Date de la facture"><Input name="date" type="date" /></F>
                <F label="Montant HT (€)"><Input name="amountHt" type="number" min="0" step="0.01" /></F>
                <F label="Fichier (PDF, PNG, JPEG, 4 Mo max) *"><Input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required /></F>
                <div className="space-y-2 rounded-md bg-muted/40 p-3 sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="ledger" /> Facture déjà payée : l’inscrire aussi au registre des achats</label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <F label="Montant TTC payé (€)"><Input name="amountTtc" type="number" min="0" step="0.01" /></F>
                    <F label="Mode de paiement"><select name="mode" className="native-select w-full" defaultValue="virement">{PAYMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></F>
                  </div>
                  <p className="text-xs text-muted-foreground">Le registre est en écriture seule : une écriture ne se retire que par une annulation motivée. Ne cochez pas si le paiement figure sur un relevé bancaire que vous importez (il serait compté deux fois).</p>
                </div>
                <div className="sm:col-span-2"><Button disabled={invBusy}>Ajouter la facture</Button></div>
              </form>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {notice && <p role="status" className="text-sm text-success">{notice}</p>}
            </TabsContent>
          )}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
