import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "./ui";
import { useAutoSettings } from "./AutoViews";
import { saveAutoSettings } from "@/lib/auto.functions";
import type { AutoSettings } from "@/lib/auto";
import type { Company } from "@/types/btp";

/** Paramètres de l'atelier : taux horaires (base des devis), TVA, durée des rendez-vous, rappels clients. */
export function GarageSettingsPanel({ company }: { company: Company }) {
  const settings = useAutoSettings(company.id);
  const save = useServerFn(saveAutoSettings),
    qc = useQueryClient();
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const s = settings.data as AutoSettings | undefined;
  if (!s)
    return (
      <Panel title="Atelier : taux horaires et rendez-vous">
        <p className="p-4 text-sm" role="status">
          Chargement…
        </p>
      </Panel>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => Math.max(0, Number(String(f.get(k) ?? "0").replace(",", ".")) || 0);
    setBusy(true);
    setMsg("");
    try {
      await save({
        data: {
          companyId: company.id,
          ...(s as AutoSettings),
          rate_mech_t1: n("rate_mech_t1"),
          rate_mech_t2: n("rate_mech_t2"),
          rate_mech_t3: n("rate_mech_t3"),
          rate_body: n("rate_body"),
          rate_paint: n("rate_paint"),
          paint_ingredients_rate: n("paint_ingredients_rate"),
          garage_vat_rate: Math.min(1, n("garage_vat_rate") / 100),
          appointment_minutes: Math.min(600, Math.max(10, Math.trunc(n("appointment_minutes")))),
          opening_hours: String(f.get("opening_hours") ?? ""),
          reminder_email: f.get("reminder_email") === "on",
          reminder_sms: false,
        },
      });
      await qc.invalidateQueries({ queryKey: ["auto-settings", company.id] });
      setMsg("Réglages de l'atelier enregistrés : les prochains devis utilisent ces taux.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  const field = (k: keyof AutoSettings, label: string, value: number | string, hint?: string) => (
    <div>
      <Label htmlFor={`gs-${k}`}>{label}</Label>
      <Input id={`gs-${k}`} name={k} inputMode="decimal" defaultValue={String(value)} />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  return (
    <Panel
      title="Atelier : taux horaires et rendez-vous"
      subtitle="Vos taux horaires HT servent à chiffrer automatiquement la main-d'œuvre des devis mécanique et carrosserie. Ils doivent aussi être affichés à l'accueil de l'atelier."
    >
      <form className="grid gap-4 p-4 sm:grid-cols-3" onSubmit={(e) => void submit(e)}>
        {field("rate_mech_t1", "Mécanique T1 (€ HT / h)", s.rate_mech_t1, "Entretien courant")}
        {field("rate_mech_t2", "Mécanique T2 (€ HT / h)", s.rate_mech_t2, "Travaux techniques")}
        {field(
          "rate_mech_t3",
          "Mécanique T3 (€ HT / h)",
          s.rate_mech_t3,
          "Haute technicité, électronique",
        )}
        {field("rate_body", "Tôlerie / carrosserie (€ HT / h)", s.rate_body)}
        {field("rate_paint", "Peinture (€ HT / h)", s.rate_paint)}
        {field(
          "paint_ingredients_rate",
          "Ingrédients peinture (€ HT / h de peinture)",
          s.paint_ingredients_rate,
        )}
        {field(
          "garage_vat_rate",
          "TVA sur les travaux (%)",
          Math.round(s.garage_vat_rate * 1000) / 10,
        )}
        {field(
          "appointment_minutes",
          "Durée d'un rendez-vous par défaut (minutes)",
          s.appointment_minutes,
        )}
        <div>
          <Label htmlFor="gs-opening">Horaires d'ouverture</Label>
          <Input id="gs-opening" name="opening_hours" defaultValue={s.opening_hours} />
        </div>
        <label className="flex items-center gap-2 rounded-md border p-3 text-sm sm:col-span-3">
          <input
            type="checkbox"
            name="reminder_email"
            defaultChecked={s.reminder_email}
            className="h-4 w-4"
          />
          <span>
            <strong>E-mails aux clients</strong> : confirmation dès la prise de rendez-vous, puis
            rappel la veille (24 h avant).
          </span>
        </label>
        <label className="flex items-center gap-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground sm:col-span-3">
          <input type="checkbox" disabled className="h-4 w-4" />
          <span>
            <strong>SMS de rappel 24 h avant</strong> : prévu dans une prochaine mise à jour. Cochez
            déjà « accepte un SMS » sur les rendez-vous des clients d'accord.
          </span>
        </label>
        <div className="flex items-center gap-3 sm:col-span-3">
          <Button disabled={busy}>Enregistrer</Button>
          {msg && (
            <span role="status" className="text-sm">
              {msg}
            </span>
          )}
        </div>
      </form>
    </Panel>
  );
}
