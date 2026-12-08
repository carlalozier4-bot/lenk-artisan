import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarClock,
  Check,
  Eye,
  LockKeyhole,
  MessageSquareQuote,
  ShieldCheck,
  FileDown,
  Star,
} from "lucide-react";
import { readImmoVip } from "@/lib/immo-vip.functions";
import { decideOwnerQuote, getOwnerDocUrl } from "@/lib/immo-owner.functions";
import { OwnerSpaceView } from "@/components/app/OwnerSpaceView";
import { ClientSpaceView } from "@/components/app/ClientSpaceView";
import { openPdf } from "@/lib/open-pdf";
import { portalTokenSchema } from "@/lib/client-portal";
import { VIP_KIND_LABEL } from "@/lib/immo-vip";
import { pageHead } from "@/lib/page-head";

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

export const Route = createFileRoute("/suivi")({
  head: () => {
    const h = pageHead(
      "Votre espace de suivi",
      "Accès privé au suivi de votre dossier immobilier.",
    );
    return {
      ...h,
      meta: [
        ...h.meta,
        { name: "robots", content: "noindex, nofollow" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: VipPage,
});

type Vip = Awaited<ReturnType<typeof readImmoVip>>;

const frEur = (n: number) =>
  n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const monthLabel = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
const downloadPdf = (bytes: Uint8Array, name: string) => {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

function RentalShell({ data, children }: { data: Vip; children: React.ReactNode }) {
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
      {children}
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

function TenantSpace({ data }: { data: Extract<Vip, { tenant: unknown }> }) {
  const t = data.tenant;
  const late = t.calls.filter(
    (c) => c.due - c.paid > 0.004 && c.period.slice(0, 7) < new Date().toISOString().slice(0, 7),
  );
  async function receipt(c: (typeof t.calls)[number]) {
    const { rentReceiptPdf } = await import("@/lib/immo-rental-pdf");
    const bytes = await rentReceiptPdf({
      agency: { name: data.agency.name, info: data.agency.address },
      property: {
        id: "x",
        address: t.property.address,
        city: t.property.city,
        owner_name: t.property.ownerName,
      },
      lease: { id: "x", tenant_name: t.name },
      call: {
        id: "x",
        period: c.period,
        rent_hc: c.rentHc,
        charges: c.charges,
        recharges: c.recharges,
        amount_due: c.due,
        amount_paid: c.paid,
        paid_on: c.paidOn,
      },
    });
    downloadPdf(bytes, `quittance-${c.period.slice(0, 7)}.pdf`);
  }
  return (
    <>
      <section className="rounded-xl border bg-card p-5">
        <p className="text-xs text-muted-foreground">{t.property.ref}</p>
        <h2 className="text-lg font-semibold">
          {[t.property.address, t.property.city].filter(Boolean).join(", ") || "Votre logement"}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Loyer {frEur(t.rentHc)} + charges {frEur(t.charges)} par mois
          {t.startOn ? ` · bail depuis le ${day(t.startOn)}` : ""}
        </p>
        {late.length > 0 ? (
          <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {late.length} échéance{late.length > 1 ? "s" : ""} en attente de règlement :{" "}
            {frEur(late.reduce((s, c) => s + c.due - c.paid, 0))}. Si vous avez déjà payé, contactez
            votre agence.
          </p>
        ) : (
          <p className="mt-3 text-sm text-green-700">Votre loyer est à jour. Merci !</p>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Mes quittances et appels de loyer</h2>
        {t.calls.length === 0 ? (
          <p className="text-sm text-muted-foreground">Vos quittances apparaîtront ici.</p>
        ) : (
          <ul className="space-y-2">
            {t.calls.map((c) => {
              const full = c.paid >= c.due && c.due > 0;
              return (
                <li
                  key={c.period}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm"
                >
                  <span className="capitalize">{monthLabel(c.period)}</span>
                  <span>{frEur(c.due)}</span>
                  <span className={full ? "text-green-700" : "text-amber-700"}>
                    {full
                      ? `Payé le ${day(c.paidOn)}`
                      : c.paid > 0
                        ? `Partiel : ${frEur(c.paid)}`
                        : "À payer"}
                  </span>
                  {c.paid > 0 ? (
                    <button
                      type="button"
                      className="flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                      onClick={() => void receipt(c)}
                    >
                      <FileDown className="h-4 w-4" />
                      {full ? "Quittance" : "Reçu"}
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function VipPage() {
  const read = useServerFn(readImmoVip);
  const [data, setData] = useState<Vip | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    const token = window.location.hash.slice(1);
    if (!portalTokenSchema.safeParse(token).success) {
      setError("Ce lien est incomplet. Demandez un nouveau lien à votre agence.");
      setLoading(false);
      return;
    }
    read({ data: { token } })
      .then(setData)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Lien invalide"))
      .finally(() => setLoading(false));
  }, [read]);

  if (loading)
    return (
      <main className="mx-auto max-w-3xl p-8">
        <p role="status">Chargement de votre espace…</p>
      </main>
    );
  if (error || !data)
    return (
      <main className="mx-auto flex max-w-md flex-col items-center gap-3 p-10 text-center">
        <LockKeyhole className="h-10 w-10 text-primary" />
        <h1 className="text-xl font-semibold">Accès impossible</h1>
        <p role="alert" className="text-sm text-muted-foreground">
          {error}
        </p>
      </main>
    );

  if ("tenant" in data)
    return (
      <RentalShell data={data}>
        <TenantSpace data={data} />
      </RentalShell>
    );
  if ("owner" in data)
    return (
      <RentalShell data={data}>
        <OwnerSpaceView
          owner={data.owner}
          agency={data.agency}
          decide={(ticketId, decision, comment) =>
            decideOwnerQuote({
              data: { token: window.location.hash.slice(1), ticketId, decision, comment },
            })
          }
          docUrl={(id) => getOwnerDocUrl({ data: { token: window.location.hash.slice(1), id } })}
        />
      </RentalShell>
    );
  return <ClientSpaceView data={data} />;
}
