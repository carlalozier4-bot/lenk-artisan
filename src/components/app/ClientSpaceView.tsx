import { CalendarClock, Check, Eye, MessageSquareQuote, ShieldCheck, Star } from "lucide-react";
import type { readImmoVip } from "@/lib/immo-vip.functions";
import { VIP_KIND_LABEL } from "@/lib/immo-vip";

type Vip = Awaited<ReturnType<typeof readImmoVip>>;
export type ClientVip = Exclude<Vip, { tenant: unknown } | { owner: unknown }>;

const eur = (n: number) =>
  n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const day = (v: string | null | undefined) =>
  v
    ? new Date(v.length <= 10 ? `${v}T00:00:00` : v).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
const dayTime = (v: string) =>
  new Date(v).toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

function Steps({ steps }: { steps: { label: string; done: boolean; current: boolean }[] }) {
  return (
    <ol className="grid gap-3 sm:grid-cols-5">
      {steps.map((s, i) => (
        <li
          key={s.label}
          className={`rounded-xl border p-3 text-sm ${s.current ? "border-primary bg-primary/5" : ""}`}
        >
          <span
            className={`mb-2 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${s.done ? "bg-primary text-primary-foreground" : s.current ? "border-2 border-primary text-primary" : "bg-muted text-muted-foreground"}`}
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

/** Espace d'un vendeur, d'un bailleur ou d'un acquéreur : suivi de son dossier (lien privé ou compte). */
export function ClientSpaceView({ data }: { data: ClientVip }) {
  const seller = data.kind !== "acquereur";
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            {data.agency.name}
          </p>
          <h1 className="text-2xl font-semibold">
            {VIP_KIND_LABEL[data.kind]} · {data.clientName}
          </h1>
          {data.negotiator && (
            <p className="text-sm text-muted-foreground">Votre conseiller : {data.negotiator}</p>
          )}
        </div>
        <span className="flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-xs">
          <ShieldCheck className="h-3.5 w-3.5" />
          Espace privé
        </span>
      </header>

      {data.message && (
        <section className="flex gap-3 rounded-xl border bg-card p-4">
          <MessageSquareQuote className="h-5 w-5 shrink-0 text-primary" />
          <p className="whitespace-pre-line text-sm">{data.message}</p>
        </section>
      )}

      {data.property && (
        <section className="rounded-xl border bg-card p-5">
          <p className="text-xs text-muted-foreground">
            {data.property.ref}
            {"mandateType" in data.property ? ` · ${data.property.mandateType}` : ""}
          </p>
          <h2 className="text-lg font-semibold">{data.property.label || "Votre bien"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              data.property.surface ? `${data.property.surface} m²` : "",
              data.property.rooms ? `${data.property.rooms} pièces` : "",
              data.property.dpe ? `DPE ${data.property.dpe}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-3 text-2xl font-semibold">
            {eur(data.property.priceFai)}{" "}
            <span className="text-sm font-normal text-muted-foreground">honoraires inclus</span>
          </p>
          {"expiresOn" in data.property && data.property.expiresOn && (
            <p className="mt-1 text-xs text-muted-foreground">
              Mandat valable jusqu'au {day(data.property.expiresOn)}
            </p>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">Où en est votre dossier</h2>
        <Steps steps={data.steps} />
      </section>

      {seller && "stats" in data && (
        <section className="grid gap-3 sm:grid-cols-4">
          {[
            ["Visites", String(data.stats.visits)],
            ["Ce mois-ci", String(data.stats.visitsThisMonth)],
            ["Intérêt moyen", data.stats.avgInterest ? `${data.stats.avgInterest}/5` : "—"],
            ["Offres reçues", String(data.stats.offers)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">{l}</p>
              <p className="mt-1 text-2xl font-semibold">{v}</p>
            </div>
          ))}
        </section>
      )}

      {seller && "feedback" in data && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Eye className="h-4 w-4" />
            Retours des visiteurs
          </h2>
          {data.feedback.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Les comptes rendus de visite apparaîtront ici.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.feedback.map((f, i) => (
                <li key={i} className="rounded-xl border bg-card p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Visite du {day(f.date)}</span>
                    {f.interest && (
                      <span className="flex items-center gap-1">
                        {Array.from({ length: 5 }, (_, k) => (
                          <Star
                            key={k}
                            className={`h-3.5 w-3.5 ${k < (f.interest ?? 0) ? "fill-amber text-amber" : "text-muted-foreground"}`}
                          />
                        ))}
                      </span>
                    )}
                  </div>
                  {f.positive && (
                    <p className="mt-2">
                      <strong>Points positifs :</strong> {f.positive}
                    </p>
                  )}
                  {f.negative && (
                    <p className="mt-1">
                      <strong>Freins :</strong> {f.negative}
                    </p>
                  )}
                  {f.price && (
                    <p className="mt-1">
                      <strong>Avis sur le prix :</strong> {f.price}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Par discrétion, l'identité des visiteurs n'est jamais affichée.
          </p>
        </section>
      )}

      {!seller && "checklist" in data && (
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Pièces à préparer</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {data.checklist.map((c) => (
              <li key={c} className="flex gap-2">
                <Check className="mt-0.5 h-4 w-4 text-primary" />
                {c}
              </li>
            ))}
          </ul>
          {data.nextAction && (
            <p className="mt-4 text-sm">
              <strong>Prochaine étape :</strong> {data.nextAction}
            </p>
          )}
        </section>
      )}

      {data.appointments.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <CalendarClock className="h-4 w-4" />
            Prochains rendez-vous
          </h2>
          <ul className="space-y-2">
            {data.appointments.map((a, i) => (
              <li key={i} className="rounded-xl border bg-card p-3 text-sm">
                <strong className="capitalize">{dayTime(a.date)}</strong> · {a.kind}
                {a.place ? ` · ${a.place}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      {seller && "diagnostics" in data && data.diagnostics && (
        <p className="text-sm text-muted-foreground">
          Diagnostics : {data.diagnostics.status}
          {data.diagnostics.date ? ` (réalisés le ${day(data.diagnostics.date)})` : ""}.
        </p>
      )}

      <footer className="border-t pt-4 text-xs text-muted-foreground">
        <p>
          {data.agency.name}
          {data.agency.address ? ` · ${data.agency.address}` : ""}
          {data.agency.phone ? ` · ${data.agency.phone}` : ""}
          {data.agency.email ? ` · ${data.agency.email}` : ""}
        </p>
        <p className="mt-1">Ce lien est personnel : ne le partagez pas.</p>
      </footer>
    </main>
  );
}
