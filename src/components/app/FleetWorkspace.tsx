import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { listBusiness } from "@/lib/btp.functions";
import { KIND_LABEL, type FleetKind } from "@/lib/fleet-catalog";
import { analyse, rentalRatio12 } from "@/lib/fleet-roi";
import { invoicesOf, kindLabelPlural, num, roiInput, text, toItem, type FleetItem, type FleetTable } from "@/lib/fleet";
import { eur, fdate } from "@/lib/fmt";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, Panel, DataTable, Status, type Col } from "./ui";
import { FleetItemDialog } from "./FleetItemDialog";
import { PendingRentals } from "./PendingRentals";
import { listPendingRentals } from "@/lib/pending-rentals.functions";

type TabKey = "vehicule" | "engin" | "materiel" | "location" | "aclasser";
const todayParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Parc & locations : véhicules, engins et matériels détaillés séparément, plus les locations avec leurs factures. */
export function FleetWorkspace({ company, scope = "all" }: { company: Company; scope?: "all" | "vehicles" }) {
  const list = useServerFn(listBusiness), today = todayParis();
  const vehicles = useQuery({ queryKey: ["business", company.id, "vehicles"], queryFn: () => list({ data: { companyId: company.id, table: "vehicles" } }) });
  const equipment = useQuery({ queryKey: ["business", company.id, "equipment"], queryFn: () => list({ data: { companyId: company.id, table: "equipment" } }), enabled: scope === "all" });
  const pendingFn = useServerFn(listPendingRentals);
  const pending = useQuery({ queryKey: ["pending-rentals", company.id], queryFn: () => pendingFn({ data: { companyId: company.id } }) });
  const [tab, setTab] = useState<TabKey>(scope === "vehicles" ? "vehicule" : "engin");
  const [dlg, setDlg] = useState<{ item: FleetItem | null; table: FleetTable; kind: FleetKind; mode: "owned" | "rented" } | null>(null);

  const items: FleetItem[] = [...(vehicles.data ?? []).map((r) => toItem("vehicles", r)), ...(scope === "all" ? (equipment.data ?? []).map((r) => toItem("equipment", r)) : [])];
  const tabs: { key: TabKey; label: string }[] = scope === "vehicles" ? [{ key: "vehicule", label: "Véhicules" }, { key: "location", label: "Locations" }, { key: "aclasser", label: `Factures à classer (${(pending.data ?? []).length})` }] : [{ key: "vehicule", label: "Véhicules" }, { key: "engin", label: "Engins" }, { key: "materiel", label: "Matériels" }, { key: "location", label: "Locations" }, { key: "aclasser", label: `Factures à classer (${(pending.data ?? []).length})` }];
  const rows = items.filter((i) => (tab === "location" || tab === "aclasser" ? i.mode === "rented" : i.mode === "owned" && i.kind === tab));
  const rentedKind: FleetKind = scope === "vehicles" ? "vehicule" : "engin";
  const openNew = () => {
    const kind: FleetKind = tab === "location" || tab === "aclasser" ? rentedKind : tab;
    setDlg({ item: null, table: kind === "vehicule" ? "vehicles" : "equipment", kind, mode: tab === "location" ? "rented" : "owned" });
  };
  const open = (i: FleetItem) => setDlg({ item: i, table: i.table, kind: i.kind, mode: i.mode });
  const err = vehicles.error || equipment.error;

  const ident: Col<FleetItem>[] = [
    { key: "name", label: "Désignation", render: (i) => <span className="font-medium">{i.row.name}</span> },
    { key: "bm", label: "Marque / modèle", render: (i) => [text(i.d["brand"]), text(i.d["model"])].filter(Boolean).join(" ") || "—" },
  ];
  const owned = (kind: FleetKind): Col<FleetItem>[] => [
    ...ident,
    ...(kind === "vehicule"
      ? [{ key: "plate", label: "Immatriculation", render: (i: FleetItem) => text(i.d["plate"]) || "—" }, { key: "km", label: "Km", align: "right" as const, render: (i: FleetItem) => num(i.d["mileage"]).toLocaleString("fr-FR") }]
      : [{ key: "serial", label: "N° de série", render: (i: FleetItem) => text(i.d["serial"]) || "—" }, { key: "lic", label: "Permis / CACES", render: (i: FleetItem) => text(i.d["license"]) || "—" }]),
    { key: "price", label: "Acquisition HT", align: "right", render: (i) => eur(num(i.row.amount_ht)) },
    { key: "paid", label: "Rentabilisé", render: (i) => {
      const r = analyse(roiInput(i), today);
      if (r.netPerYear <= 0) return <Status tone="neutral">À renseigner</Status>;
      return <span className="inline-flex items-center gap-2">{String(r.paidBackPct).replace(".", ",")} %{r.paidBackPct >= 100 ? <Status tone="success">Oui</Status> : r.paybackDate ? <span className="text-xs text-muted-foreground">→ {fdate(r.paybackDate)}</span> : null}</span>;
    } },
    { key: "check", label: kind === "vehicule" ? "Contrôle technique" : "Prochaine VGP", render: (i) => {
      const due = text(i.row["due_date"]).slice(0, 10); if (!due) return "—";
      const late = due < today; return <span className="inline-flex items-center gap-2">{fdate(due)}{late && <Status tone="danger">Dépassé</Status>}</span>;
    } },
    { key: "open", label: "", render: (i) => <Button size="sm" variant="outline" onClick={() => open(i)}>Fiche</Button> },
  ];
  const rented: Col<FleetItem>[] = [
    ...ident,
    { key: "kind", label: "Type", render: (i) => KIND_LABEL[i.kind] },
    { key: "sup", label: "Loueur", render: (i) => text(i.d["supplier"]) || "—" },
    { key: "period", label: "Période", render: (i) => (text(i.d["start"]) || text(i.d["end"]) ? `${text(i.d["start"]) ? fdate(text(i.d["start"])) : "?"} → ${text(i.d["end"]) ? fdate(text(i.d["end"])) : "?"}` : "—") },
    { key: "cost", label: "Coût HT", align: "right", render: (i) => eur(num(i.row.amount_ht)) },
    { key: "ratio", label: "Location sur 12 mois", align: "right", render: (i) => { const r = rentalRatio12({ dailyRental: num(i.d["dailyRental"]), daysPerYear: num(i.d["daysPerYear"]), price: 0, annualCosts: 0 }); return r.rentalPerYear ? eur(r.rentalPerYear) : "—"; } },
    { key: "inv", label: "Factures", render: (i) => { const n = invoicesOf(i.d).length; return n ? <Status tone="success">{n} jointe{n > 1 ? "s" : ""}</Status> : <Status tone="warning">Aucune</Status>; } },
    { key: "open", label: "", render: (i) => <Button size="sm" variant="outline" onClick={() => open(i)}>Fiche</Button> },
  ];

  if (tab === "aclasser") {
    return (
      <>
        <PageHeader pole={company.name} title={scope === "vehicles" ? "Véhicules" : "Parc & locations"} />
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}><TabsList className="mb-4">{tabs.map((t) => <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>)}</TabsList></Tabs>
        <PendingRentals company={company} items={items} />
      </>
    );
  }
  return (
    <>
      <PageHeader pole={company.name} title={scope === "vehicles" ? "Véhicules" : "Parc & locations"} actions={<Button onClick={openNew}><Plus />{tab === "location" ? "Ajouter une location" : `Ajouter un ${KIND_LABEL[tab].toLowerCase()}`}</Button>} />
      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}><TabsList className="mb-4">{tabs.map((t) => <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>)}</TabsList></Tabs>
      <Panel title={tab === "location" ? "Locations (engins, matériels, véhicules loués)" : `${kindLabelPlural[tab]} du parc propre`}>
        {err ? <p role="alert" className="p-4">Chargement impossible.</p> : rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Rien ici pour l’instant. {tab === "location" ? "Ajoutez une location pour y joindre sa facture." : "Ajoutez une fiche : cherchez le modèle dans la base BTP pour la pré-remplir."}</p> : <DataTable rows={rows} cols={tab === "location" ? rented : owned(tab)} onRowClick={open} />}
      </Panel>
      {dlg && <FleetItemDialog key={dlg.item?.row.id ?? `new-${dlg.table}-${dlg.kind}-${dlg.mode}`} company={company} item={dlg.item} table={dlg.table} kind={dlg.kind} mode={dlg.mode} onClose={() => setDlg(null)} />}
    </>
  );
}
