import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Crown, Images, ShieldCheck, Users, Euro } from "lucide-react";
import { PageHeader, Kpi, KpiGrid, Panel, DataTable, Status, Code, Gauge } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CLIENTS, JALONS } from "@/data/mock";
import { eur } from "@/lib/fmt";

export const Route = createFileRoute("/clients")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Clients & Portail VIP — LENK OS" },
      { name: "description", content: "CRM maîtres d'ouvrage, marchés, encaissements et portail client VIP." },
      { property: "og:title", content: "Clients & Portail VIP — LENK OS" },
      { property: "og:description", content: "CRM maîtres d'ouvrage, marchés, encaissements et portail client VIP." },
    ],
  }),
  component: Clients,
});

type C = (typeof CLIENTS)[number];

function Clients() {
  const [open, setOpen] = useState<C | null>(null);
  return (
    <>
      <PageHeader pole="Commercial & Études" title="Clients & Espace VIP" description="Maîtres d'ouvrage, marchés signés et accès au portail de suivi client." />
      <KpiGrid>
        <Kpi label="Total clients actifs" value="3" icon={Users} />
        <Kpi label="Clients statut VIP" value="2" icon={Crown} tone="warning" />
        <Kpi label="Montant marchés HT cumulés" value={eur(245500)} icon={Euro} />
        <Kpi label="Conformité décennale SMABTP" value="100 %" icon={ShieldCheck} tone="success" />
      </KpiGrid>
      <Panel title="Registre CRM">
        <DataTable<C>
          rows={CLIENTS}
          cols={[
            { key: "c", label: "Code chantier", render: (r) => <Code>{r.code}</Code> },
            { key: "n", label: "Maître d'ouvrage", render: (r) => <span className="font-medium">{r.nom}</span> },
            { key: "t", label: "Type", render: (r) => <Status tone={r.type === "Pro" ? "info" : "neutral"}>{r.type}</Status> },
            { key: "v", label: "VIP", render: (r) => (r.vip ? <Status tone="warning">VIP</Status> : "—") },
            { key: "ct", label: "Contact", render: (r) => <span className="text-muted-foreground">{r.contact}</span> },
            { key: "vi", label: "Ville", render: (r) => r.ville },
            { key: "m", label: "Marché HT", align: "right", render: (r) => eur(r.marche) },
            { key: "f", label: "Facturé HT", align: "right", render: (r) => eur(r.facture) },
            { key: "e", label: "Encaissé HT", align: "right", render: (r) => eur(r.encaisse) },
            { key: "s", label: "Statut", render: (r) => <Status tone={r.statut === "En cours" ? "info" : "brand"}>{r.statut}</Status> },
            { key: "d", label: "Décennale", render: (r) => <span className="text-xs">{r.decennale}</span> },
            { key: "a", label: "", render: (r) => (
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setOpen(r)}><Images /> Galerie</Button>
                <Button size="sm" onClick={() => setOpen(r)}><Crown /> Portail VIP</Button>
              </div>
            )},
          ]}
        />
      </Panel>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-2xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>Espace client · {open.nom}</DialogTitle>
                <DialogDescription>Chantier {open.code} — {open.ville}</DialogDescription>
              </DialogHeader>
              <div className="rounded-md border p-3">
                <div className="mb-2 text-xs text-muted-foreground">Avancement global</div>
                <Gauge value={open.facture / open.marche} tone="success" />
              </div>
              <div className="space-y-2">
                {JALONS.filter((j) => j.code === open.code).map((j) => (
                  <div key={j.n} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                    <span>{j.corps} · {j.des}</span>
                    <Status tone={j.statut === "Terminé" ? "success" : j.statut === "En cours" ? "info" : "neutral"}>{j.statut}</Status>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {["Avant travaux", "Gros œuvre", "Second œuvre"].map((t, i) => (
                  <div key={t} className="flex aspect-video items-end rounded-md p-2 text-[11px] font-medium text-primary-foreground" style={{ background: `linear-gradient(135deg, var(--chart-${i + 1}), var(--chart-5))` }}>
                    {t}
                  </div>
                ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
