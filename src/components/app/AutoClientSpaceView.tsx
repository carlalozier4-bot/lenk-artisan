import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Download, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  claimAutoClientPayment,
  getMyAutoSalePdf,
  type AutoClientLocked,
  type AutoClientSpace,
} from "@/lib/auto-vip.functions";
import type { Step } from "@/lib/auto-vip";

const eur = (n: number) =>
  n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const day = (v: string | null | undefined) =>
  v ? new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : "—";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="grid gap-3 sm:grid-cols-5">
      {steps.map((s, i) => (
        <li
          key={s.label}
          className={`rounded-xl border p-3 text-sm ${s.current ? "border-primary bg-primary/5" : ""}`}
        >
          <span
            className={`mb-2 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${s.done ? "bg-primary text-primary-foreground" : s.current ? "border-2 border-primary text-primary" : "border text-muted-foreground"}`}
          >
            {s.done ? <Check className="h-4 w-4" /> : i + 1}
          </span>
          <span className={s.done || s.current ? "font-medium" : "text-muted-foreground"}>
            {s.label}
          </span>
          {s.current && <span className="mt-1 block text-xs text-primary">En cours</span>}
        </li>
      ))}
    </ol>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Line({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b py-1.5 text-sm last:border-0">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-right font-medium">{v}</span>
    </div>
  );
}

type Vehicle = NonNullable<Extract<AutoClientSpace, { kind: "acquereur" }>["vehicle"]>;
function VehicleCard({ v }: { v: Vehicle | null }) {
  if (!v) return null;
  return (
    <Card title={v.label}>
      {v.version && <Line k="Version" v={v.version} />}
      {v.plate && <Line k="Immatriculation" v={v.plate} />}
      {v.firstRegistration && <Line k="1re mise en circulation" v={day(v.firstRegistration)} />}
      {v.mileage !== null && <Line k="Kilométrage" v={`${v.mileage.toLocaleString("fr-FR")} km`} />}
      {v.energy && <Line k="Énergie" v={v.energy} />}
      {v.gearbox && <Line k="Boîte" v={v.gearbox} />}
    </Card>
  );
}

function Header({ data }: { data: AutoClientSpace | AutoClientLocked }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          {data.agency.name}
        </p>
        <h1 className="text-2xl font-semibold">
          {data.label} · {data.clientName}
        </h1>
        <p className="text-sm text-muted-foreground">
          {[data.agency.address, data.agency.phone, data.agency.email].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span className="flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-xs">
        <ShieldCheck className="h-3.5 w-3.5" />
        Espace privé
      </span>
    </header>
  );
}

/** Espace non encore réglé : le client paie le négoce par son lien, puis le négoce confirme. */
function Locked({ data }: { data: AutoClientLocked }) {
  const claim = useServerFn(claimAutoClientPayment),
    qc = useQueryClient();
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  async function declare() {
    setBusy(true);
    try {
      await claim({ data: { accountId: data.accountId } });
      await qc.invalidateQueries({ queryKey: ["client-space"] });
      setMsg("Merci : votre négociant confirme la réception et votre espace s'ouvre.");
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="space-y-6">
      <Header data={data} />
      <Card title={data.expired ? "Votre accès est arrivé à échéance" : "Activez votre espace"}>
        <p className="text-sm">
          L'accès à votre espace coûte <strong>{eur(data.priceCents / 100)}</strong> pour un an,
          réglés directement à {data.agency.name}.
        </p>
        {data.claimed ? (
          <p className="mt-3 text-sm text-primary">
            Paiement déclaré : en attente de confirmation par votre négociant.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {data.paymentUrl ? (
              <Button asChild>
                <a href={data.paymentUrl} target="_blank" rel="noopener noreferrer">
                  Payer mon accès
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                Votre négociant vous indiquera comment régler (lien de paiement non renseigné).
              </p>
            )}
            <Button variant="outline" disabled={busy} onClick={() => void declare()}>
              J'ai payé
            </Button>
          </div>
        )}
        {msg && (
          <p role="status" className="mt-3 text-sm">
            {msg}
          </p>
        )}
      </Card>
    </main>
  );
}

function BuyerPdf({ accountId, canInvoice }: { accountId: string; canInvoice: boolean }) {
  const pdf = useServerFn(getMyAutoSalePdf);
  const [busy, setBusy] = useState("");
  async function get(kind: "commande" | "facture") {
    setBusy(kind);
    try {
      const r = await pdf({ data: { accountId, kind } });
      const a = document.createElement("a");
      a.href = `data:application/pdf;base64,${r.base64}`;
      a.download = r.name;
      a.click();
    } catch (e) {
      window.alert(errMsg(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={busy !== ""} onClick={() => void get("commande")}>
        <Download /> Bon de commande
      </Button>
      {canInvoice && (
        <Button variant="outline" disabled={busy !== ""} onClick={() => void get("facture")}>
          <Download /> Facture
        </Button>
      )}
    </div>
  );
}

/** Espace d'un client du négoce : acquéreur, déposant ou client gestion de parc. */
export function AutoClientSpaceView({ data }: { data: AutoClientSpace | AutoClientLocked }) {
  if ("locked" in data) return <Locked data={data} />;
  if (data.kind === "acquereur")
    return (
      <main className="space-y-6">
        <Header data={data} />
        <Steps steps={data.steps} />
        <div className="grid gap-4 md:grid-cols-2">
          <VehicleCard v={data.vehicle} />
          <Card title={`Votre commande ${data.sale.ref}`}>
            <Line k="Statut" v={data.sale.status} />
            {data.sale.date && <Line k="Date" v={day(data.sale.date)} />}
            <Line k="Total TTC" v={eur(data.sale.total)} />
            <Line k="Acompte versé" v={eur(data.sale.deposit)} />
            <Line k="Reste à régler" v={eur(data.sale.balance)} />
            <div className="mt-3">
              <BuyerPdf accountId={data.accountId} canInvoice={data.sale.canInvoice} />
            </div>
          </Card>
          <Card title="Carte grise">
            {data.registration.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                La démarche sera lancée par votre négociant.
              </p>
            ) : (
              data.registration.map((r, i) => (
                <Line
                  key={i}
                  k={r.kind}
                  v={`${r.status}${r.doneOn ? ` · ${day(r.doneOn)}` : ""}`}
                />
              ))
            )}
          </Card>
          <Card title="Garantie">
            {data.warranty ? (
              <>
                <Line k="Garantie" v={data.warranty.kind} />
                <Line k="Jusqu'au" v={day(data.warranty.endsOn)} />
                <Line k="Statut" v={data.warranty.status} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Elle apparaîtra ici à la livraison.</p>
            )}
          </Card>
        </div>
      </main>
    );
  if (data.kind === "deposant")
    return (
      <main className="space-y-6">
        <Header data={data} />
        <Steps steps={data.steps} />
        <div className="grid gap-4 md:grid-cols-2">
          <VehicleCard v={data.vehicle} />
          <Card title={`Dépôt-vente ${data.consignment.ref}`}>
            <Line k="Statut" v={data.consignment.status} />
            <Line k="Signé le" v={day(data.consignment.signedOn)} />
            <Line k="Fin du mandat" v={day(data.consignment.endsOn)} />
            <Line k="Prix net vendeur" v={eur(data.consignment.netPrice)} />
            {data.consignment.askingPrice !== null && (
              <Line k="Prix affiché" v={eur(data.consignment.askingPrice)} />
            )}
            {data.consignment.paidOn && <Line k="Reversé le" v={day(data.consignment.paidOn)} />}
          </Card>
          <Card title="Annonces">
            <Line k="En ligne" v={data.totals.online} />
            <Line k="Vues" v={data.totals.views} />
            <Line k="Contacts" v={data.totals.contacts} />
            {data.listings.map((l, i) => (
              <Line
                key={i}
                k={l.platform}
                v={
                  l.url ? (
                    <a className="underline" href={l.url} target="_blank" rel="noopener noreferrer">
                      {l.status}
                    </a>
                  ) : (
                    l.status
                  )
                }
              />
            ))}
          </Card>
          <Card title="Essais">
            {data.testDrives.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun essai pour l'instant.</p>
            ) : (
              data.testDrives.map((t, i) => <Line key={i} k={day(t.date)} v={t.outcome || "—"} />)
            )}
          </Card>
        </div>
      </main>
    );
  return (
    <main className="space-y-6">
      <Header data={data} />
      {data.alerts.length > 0 && (
        <Card title="Échéances à venir (60 jours)">
          {data.alerts.map((a, i) => (
            <p key={i} className="flex gap-2 text-sm">
              <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
              <span>
                <strong>{a.vehicle}</strong> : {a.due.join(", ")}
              </span>
            </p>
          ))}
        </Card>
      )}
      <Card title={`Vos véhicules (${data.vehicles.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1">Véhicule</th>
                <th>Immat.</th>
                <th>Conducteur</th>
                <th>Entretien</th>
                <th>Contrôle technique</th>
                <th>Assurance</th>
                <th>Fin de contrat</th>
              </tr>
            </thead>
            <tbody>
              {data.vehicles.map((v, i) => (
                <tr key={i} className="border-t">
                  <td className="py-1.5">{v.label}</td>
                  <td>{v.plate}</td>
                  <td>{v.driver || "—"}</td>
                  <td>{day(v.nextService)}</td>
                  <td>{day(v.nextCt)}</td>
                  <td>{day(v.insuranceEnds)}</td>
                  <td>{day(v.contractEnds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {data.mandates.length > 0 && (
        <Card title="Vos recherches et mandats">
          {data.mandates.map((m, i) => (
            <Line key={i} k={`${m.ref} · ${m.wanted || m.kind}`} v={m.status} />
          ))}
        </Card>
      )}
    </main>
  );
}
