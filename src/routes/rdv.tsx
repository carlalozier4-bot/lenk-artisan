import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Check, X } from "lucide-react";
import { answerAppointment } from "@/lib/immo-appointments.functions";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/rdv")({
  validateSearch: (s: Record<string, unknown>): { t?: string } =>
    typeof s["t"] === "string" ? { t: s["t"] } : {},
  head: () => {
    const h = pageHead("Votre rendez-vous", "Confirmez ou annulez votre rendez-vous.");
    return {
      ...h,
      meta: [
        ...h.meta,
        { name: "robots", content: "noindex, nofollow" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: Rdv,
});

type Info = Awaited<ReturnType<typeof answerAppointment>>;

function Rdv() {
  const { t } = Route.useSearch();
  const call = useServerFn(answerAppointment);
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!t) {
      setError("Lien incomplet. Contactez votre agence.");
      return;
    }
    call({ data: { token: t, action: "read" } })
      .then(setInfo)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Lien invalide."));
  }, [t, call]);
  async function act(action: "confirm" | "decline") {
    if (!t) return;
    setBusy(true);
    setError("");
    try {
      setInfo(await call({ data: { token: t, action } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Opération impossible.");
    } finally {
      setBusy(false);
    }
  }
  const when = info
    ? new Date(info.startsAt).toLocaleString("fr-FR", {
        timeZone: "Europe/Paris",
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  return (
    <main className="mx-auto max-w-md space-y-5 px-4 py-10">
      <h1 className="flex items-center gap-2 text-2xl font-semibold">
        <CalendarClock className="h-6 w-6 text-primary" />
        Votre rendez-vous
      </h1>
      {error && (
        <p role="alert" className="rounded-lg border p-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {info && (
        <section className="space-y-3 rounded-xl border bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            {info.agency}
          </p>
          <p className="font-medium">{info.kind}</p>
          <p className="text-sm">{when}</p>
          {info.place && <p className="text-sm text-muted-foreground">Lieu : {info.place}</p>}
          <p role="status" className="text-sm font-medium">
            {info.status === "Confirmé"
              ? "✅ Rendez-vous confirmé. Merci !"
              : info.status === "Annulé"
                ? "Rendez-vous annulé. Votre agence vous recontactera."
                : "Merci de confirmer votre présence."}
          </p>
          {info.status !== "Réalisé" && (
            <div className="flex flex-wrap gap-2 pt-1">
              {info.status !== "Confirmé" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act("confirm")}
                  className="flex items-center gap-1 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  Je confirme
                </button>
              )}
              {info.status !== "Annulé" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act("decline")}
                  className="flex items-center gap-1 rounded-md border px-4 py-2 text-sm disabled:opacity-60"
                >
                  <X className="h-4 w-4" />
                  J'annule
                </button>
              )}
            </div>
          )}
          {info.phone && (
            <p className="text-xs text-muted-foreground">Pour un autre créneau : {info.phone}</p>
          )}
        </section>
      )}
    </main>
  );
}
