import { useState } from "react";
import { FileDown } from "lucide-react";
import { openPdf } from "@/lib/open-pdf";
import type { ownerSpaceData } from "@/lib/immo-owner-space.server";

type OwnerData = Awaited<ReturnType<typeof ownerSpaceData>>["owner"];

const frEur = (n: number) =>
  n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const monthLabel = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
const day = (v: string | null | undefined) =>
  v
    ? new Date(v.length <= 10 ? `${v}T00:00:00` : v).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";

const RENT_STATE = {
  paye: ["Loyer du mois encaissé", "text-green-700"],
  partiel: ["Loyer du mois partiellement payé", "text-amber-700"],
  attente: ["Loyer du mois en attente", "text-amber-700"],
  non_appele: ["Loyer du mois pas encore appelé", "text-muted-foreground"],
  vacant: ["Bien vacant", "text-muted-foreground"],
} as const;
const DOC_KIND: Record<string, string> = {
  bail_signe: "Bail signé",
  edl_signe: "État des lieux signé",
  assurance: "Assurance du locataire",
};

export function OwnerSpaceView({
  owner: o,
  agency,
  decide,
  docUrl,
}: {
  owner: OwnerData;
  agency: { name: string; address: string };
  decide: (ticketId: string, decision: "accepte" | "refuse", comment: string) => Promise<unknown>;
  docUrl: (id: string) => Promise<{ url: string }>;
}) {
  const [done, setDone] = useState<Record<string, { decision: string; comment: string }>>({}),
    [comments, setComments] = useState<Record<string, string>>({}),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState("");
  const tickets = o.tickets.map((t) => (done[t.id] ? { ...t, ...done[t.id] } : t));
  const pending = tickets.filter((t) => t.decision === "en_attente");
  async function answer(id: string, decision: "accepte" | "refuse") {
    setBusy(id);
    setNotice("");
    try {
      const comment = comments[id] ?? "";
      await decide(id, decision, comment);
      setDone((d) => ({ ...d, [id]: { decision, comment } }));
      setNotice("Votre réponse a été transmise à l'agence.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Réponse impossible");
    } finally {
      setBusy("");
    }
  }
  async function openDoc(id: string) {
    setNotice("");
    try {
      const r = await docUrl(id);
      window.open(r.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Document indisponible");
    }
  }
  async function statement(p: (typeof o.payouts)[number]) {
    const { ownerStatementPdf } = await import("@/lib/immo-rental-pdf");
    await openPdf(
      () =>
        ownerStatementPdf({
          agency: { name: agency.name, info: agency.address },
          owner: o.name,
          month: p.period,
          lines: [
            {
              propertyId: "all",
              propertyRef: "",
              address:
                o.properties.length > 1 ? "Ensemble de vos biens" : (o.properties[0]?.label ?? ""),
              collected: p.collected,
              fees: p.fees,
              expenses: p.expenses,
              net: p.net,
            },
          ],
          totals: { collected: p.collected, fees: p.fees, expenses: p.expenses, net: p.net },
          comment: p.comment,
        }),
      `compte-rendu-${p.period.slice(0, 7)}.pdf`,
    );
  }
  return (
    <>
      {notice && (
        <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      {pending.length > 0 && (
        <section className="space-y-3 rounded-xl border-2 border-amber-400 bg-amber-50 p-5">
          <h2 className="text-lg font-semibold">
            {pending.length === 1
              ? "Un devis attend votre accord"
              : `${pending.length} devis attendent votre accord`}
          </h2>
          {pending.map((t) => (
            <div key={t.id} className="space-y-2 rounded-lg bg-card p-4 text-sm">
              <p>
                <strong>{t.subject}</strong> · {t.property}
              </p>
              <p>
                {t.quoteLabel} : <strong>{frEur(t.quoteAmount ?? 0)}</strong>
              </p>
              <input
                aria-label="Commentaire (facultatif)"
                placeholder="Commentaire (facultatif)"
                maxLength={500}
                className="w-full rounded-md border bg-background px-3 py-2"
                value={comments[t.id] ?? ""}
                onChange={(e) => setComments((c) => ({ ...c, [t.id]: e.target.value }))}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy === t.id}
                  className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
                  onClick={() => void answer(t.id, "accepte")}
                >
                  J'accepte le devis
                </button>
                <button
                  type="button"
                  disabled={busy === t.id}
                  className="rounded-md border px-4 py-2 disabled:opacity-60"
                  onClick={() => void answer(t.id, "refuse")}
                >
                  Je refuse
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      <section className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Vos biens en gestion</h2>
        <ul className="mt-3 divide-y text-sm">
          {o.properties.map((p) => {
            const [txt, cls] = RENT_STATE[p.rentState];
            return (
              <li key={p.ref + p.label} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <strong>{p.ref}</strong> · {p.label}
                  {p.tenant && (
                    <span className="block text-muted-foreground">
                      Locataire : {p.tenant} · {frEur(p.rent)} / mois
                    </span>
                  )}
                </span>
                <span className="text-right">
                  <span className="block text-muted-foreground">{p.status}</span>
                  <span className={cls}>{txt}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Interventions et travaux</h2>
        {tickets.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune intervention en cours sur vos biens.
          </p>
        ) : (
          <ul className="space-y-2">
            {tickets.map((t) => (
              <li key={t.id} className="rounded-xl border bg-card p-4 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{t.subject}</strong>
                  <span className="text-muted-foreground">{t.status}</span>
                </div>
                <p className="text-muted-foreground">
                  {t.property} · {t.type} · {day(t.date)}
                </p>
                {t.decision && t.decision !== "en_attente" && (
                  <p className="mt-1">
                    Devis {frEur(t.quoteAmount ?? 0)} ({t.quoteLabel}) :{" "}
                    <strong>{t.decision === "accepte" ? "accepté" : "refusé"}</strong>
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Mes comptes rendus de gestion</h2>
        {o.payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Vos comptes rendus mensuels apparaîtront ici.
          </p>
        ) : (
          <ul className="space-y-3">
            {o.payouts.map((p) => (
              <li key={p.period} className="rounded-xl border bg-card p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="capitalize">{monthLabel(p.period)}</strong>
                  <span className={p.paidOn ? "text-green-700" : "text-amber-700"}>
                    {p.paidOn ? `Reversé le ${day(p.paidOn)}` : "En cours de reversement"}
                  </span>
                </div>
                <p className="mt-2 text-muted-foreground">
                  Encaissé {frEur(p.collected)} · Honoraires {frEur(p.fees)} · Dépenses{" "}
                  {frEur(p.expenses)}
                </p>
                <p className="mt-1 text-base font-semibold">Net : {frEur(p.net)}</p>
                {p.comment && (
                  <p className="mt-2 whitespace-pre-line rounded-lg bg-muted p-3">{p.comment}</p>
                )}
                <button
                  type="button"
                  className="mt-2 flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                  onClick={() => void statement(p)}
                >
                  <FileDown className="h-4 w-4" />
                  Ouvrir le compte rendu (PDF)
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Documents</h2>
        {o.documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Les baux et états des lieux signés de vos biens apparaîtront ici.
          </p>
        ) : (
          <ul className="space-y-2">
            {o.documents.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm"
              >
                <span>
                  <strong>{DOC_KIND[d.kind] ?? d.kind}</strong> · {d.label}
                  <span className="block text-muted-foreground">
                    {d.property} · {day(d.date)}
                  </span>
                </span>
                <button
                  type="button"
                  className="flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                  onClick={() => void openDoc(d.id)}
                >
                  <FileDown className="h-4 w-4" />
                  Ouvrir
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
