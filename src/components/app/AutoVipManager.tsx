import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import {
  confirmAutoClientPayment,
  inviteAutoClient,
  listAutoClientAccess,
  listAutoVipTargets,
  saveAutoVipBilling,
  setAutoClientAccess,
  type AutoClientAccess,
} from "@/lib/auto-vip.functions";
import { AUTO_VIP_KINDS, AUTO_VIP_LABEL, AUTO_VIP_PITCH, type AutoVipKind } from "@/lib/auto-vip";
import type { Company } from "@/types/btp";

const day = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString("fr-FR") : "—");
const eur = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

function accessState(a: AutoClientAccess) {
  if (a.revoked_at) return { tone: "neutral" as const, label: "Coupé" };
  if (a.open) return { tone: "success" as const, label: "Actif" };
  if (a.payment_claimed_at) return { tone: "info" as const, label: "Paiement déclaré" };
  return { tone: "warning" as const, label: a.paid_until ? "Expiré" : "En attente de paiement" };
}

/** Espaces VIP du négoce : acquéreurs, déposants (dépôt-vente) et clients gestion de parc. */
export function AutoVipManager({ company }: { company: Company }) {
  const list = useServerFn(listAutoClientAccess),
    targets = useServerFn(listAutoVipTargets),
    invite = useServerFn(inviteAutoClient),
    setAccess = useServerFn(setAutoClientAccess),
    confirm = useServerFn(confirmAutoClientPayment),
    saveBilling = useServerFn(saveAutoVipBilling),
    qc = useQueryClient();
  const access = useQuery({
    queryKey: ["auto-vip", company.id],
    queryFn: () => list({ data: { companyId: company.id } }),
  });
  const options = useQuery({
    queryKey: ["auto-vip-targets", company.id],
    queryFn: () => targets({ data: { companyId: company.id } }),
  });
  const [open, setOpen] = useState(false),
    [kind, setKind] = useState<AutoVipKind>("acquereur"),
    [refId, setRefId] = useState(""),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(""),
    [msg, setMsg] = useState(""),
    [link, setLink] = useState("");
  const choices = useMemo(
    () => (options.data ?? []).filter((o) => o.kind === kind),
    [options.data, kind],
  );
  const refresh = () => qc.invalidateQueries({ queryKey: ["auto-vip", company.id] });

  function pick(id: string) {
    setRefId(id);
    const o = choices.find((c) => c.id === id);
    if (o) {
      setName(o.name);
      setEmail(o.email);
    }
  }
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy("invite");
    setMsg("");
    try {
      const r = await invite({
        data: {
          companyId: company.id,
          kind,
          refId,
          clientName: name,
          email,
          origin: window.location.origin,
          send: true,
        },
      });
      setLink(r.link);
      setMsg(
        r.emailed
          ? `Invitation envoyée à ${r.email}. Le lien est valable 7 jours.`
          : "E-mail non envoyé : copiez le lien ci-dessous et transmettez-le au client.",
      );
      await refresh();
    } catch (err) {
      setMsg(errMsg(err));
    } finally {
      setBusy("");
    }
  }
  async function act(id: string, what: "pay" | "cut" | "reopen") {
    setBusy(id);
    try {
      if (what === "pay") await confirm({ data: { companyId: company.id, id } });
      else await setAccess({ data: { companyId: company.id, id, revoked: what === "cut" } });
      await refresh();
    } catch (err) {
      window.alert(errMsg(err));
    } finally {
      setBusy("");
    }
  }
  async function billing(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy("billing");
    setMsg("");
    try {
      await saveBilling({
        data: {
          companyId: company.id,
          paymentUrl: String(f.get("url") ?? "").trim(),
          priceCents: Math.round(Number(String(f.get("price") ?? "0").replace(",", ".")) * 100),
        },
      });
      setMsg("Réglages de paiement enregistrés.");
      await refresh();
    } catch (err) {
      setMsg(errMsg(err));
    } finally {
      setBusy("");
    }
  }

  const d = access.data;
  const rows = d?.accounts ?? [];
  return (
    <div className="space-y-6">
      <PageHeader
        pole="Ventes & Facturation"
        title="Espaces VIP clients"
        description="Un espace privé, avec e-mail et mot de passe, pour vos acquéreurs, vos déposants en dépôt-vente et vos clients en gestion de parc."
        actions={
          <Button
            onClick={() => {
              setOpen(true);
              setLink("");
              setMsg("");
            }}
          >
            <Plus /> Inviter un client
          </Button>
        }
      />
      <KpiGrid>
        <Kpi label="Espaces actifs" value={String(d?.active ?? 0)} />
        <Kpi
          label="En attente de paiement"
          value={String(rows.filter((a) => !a.revoked_at && !a.open).length)}
          tone="warning"
        />
        <Kpi
          label="Prix de l'accès client"
          value={d ? (d.billing.priceCents ? `${eur(d.billing.priceCents)} / an` : "Gratuit") : "—"}
        />
        <Kpi
          label="Coût LENK OS ce mois"
          value={d ? eur(d.monthlyCents) : "—"}
          hint="Par espace actif, dégressif"
        />
      </KpiGrid>

      <Panel
        title="Paiement de l'accès par le client"
        subtitle="Le client vous règle directement par votre lien de paiement (Stripe, SumUp, PayPal…). Vous confirmez la réception : l'accès s'ouvre pour un an. LENK OS vous facture chaque mois par espace actif."
      >
        <form
          key={`${d?.billing.paymentUrl}-${d?.billing.priceCents}`}
          className="grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end"
          onSubmit={(e) => void billing(e)}
        >
          <div>
            <Label htmlFor="vip-url">Votre lien de paiement (https://…)</Label>
            <Input
              id="vip-url"
              name="url"
              type="url"
              defaultValue={d?.billing.paymentUrl ?? ""}
              placeholder="https://buy.stripe.com/…"
            />
          </div>
          <div>
            <Label htmlFor="vip-price">Prix par an (€, 0 = gratuit)</Label>
            <Input
              id="vip-price"
              name="price"
              inputMode="decimal"
              defaultValue={d ? String(d.billing.priceCents / 100) : "49"}
            />
          </div>
          <Button disabled={busy === "billing"}>Enregistrer</Button>
        </form>
      </Panel>

      {msg && !open && (
        <p role="status" className="text-sm">
          {msg}
        </p>
      )}

      <Panel title="Clients invités">
        {access.isPending ? (
          <p role="status">Chargement…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun espace pour l'instant. Invitez un acquéreur depuis une vente, un déposant depuis
            un dépôt-vente ou un client dont vous gérez le parc.
          </p>
        ) : (
          <DataTable
            rows={rows}
            cols={[
              { key: "client", label: "Client", render: (a) => a.client_name },
              { key: "kind", label: "Espace", render: (a) => AUTO_VIP_LABEL[a.kind] },
              {
                key: "state",
                label: "État",
                render: (a) => {
                  const s = accessState(a);
                  return <Status tone={s.tone}>{s.label}</Status>;
                },
              },
              { key: "until", label: "Réglé jusqu'au", render: (a) => day(a.paid_until) },
              { key: "since", label: "Créé le", render: (a) => day(a.created_at) },
              {
                key: "actions",
                label: "",
                align: "right",
                render: (a) => (
                  <span className="flex justify-end gap-2">
                    {!a.revoked_at && !a.open && (
                      <Button
                        size="sm"
                        disabled={busy === a.id}
                        onClick={() => void act(a.id, "pay")}
                      >
                        Paiement reçu
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === a.id}
                      onClick={() => void act(a.id, a.revoked_at ? "reopen" : "cut")}
                    >
                      {a.revoked_at ? "Réactiver" : "Couper l'accès"}
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </Panel>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Inviter un client dans son espace</DialogTitle>
            <DialogDescription>
              Le client reçoit un lien valable 7 jours pour créer son mot de passe.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(e) => void send(e)}>
            <div className="grid grid-cols-3 gap-2">
              {AUTO_VIP_KINDS.map((k) => (
                <Button
                  key={k}
                  type="button"
                  variant={k === kind ? "default" : "outline"}
                  size="sm"
                  onClick={() => {
                    setKind(k);
                    setRefId("");
                  }}
                >
                  {AUTO_VIP_LABEL[k].replace("Espace ", "")}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Le client verra {AUTO_VIP_PITCH[kind]}.</p>
            <Label htmlFor="vip-ref">
              {kind === "acquereur"
                ? "Vente concernée"
                : kind === "deposant"
                  ? "Dépôt-vente concerné"
                  : "Client gestion de parc"}
            </Label>
            <select
              id="vip-ref"
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={refId}
              onChange={(e) => pick(e.target.value)}
              required
            >
              <option value="">— Choisir —</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            {choices.length === 0 && !options.isPending && (
              <p className="text-xs text-muted-foreground">
                Aucun dossier de ce type : créez d'abord la vente, le dépôt-vente ou le véhicule de
                parc.
              </p>
            )}
            <Label htmlFor="vip-name">Nom du client</Label>
            <Input id="vip-name" value={name} onChange={(e) => setName(e.target.value)} required />
            <Label htmlFor="vip-mail">E-mail (identifiant de connexion)</Label>
            <Input
              id="vip-mail"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Button className="w-full" disabled={busy === "invite" || !refId}>
              {busy === "invite" ? "Envoi…" : "Envoyer l'invitation"}
            </Button>
            {msg && (
              <p role="status" className="text-sm">
                {msg}
              </p>
            )}
            {link && (
              <div className="flex gap-2">
                <Input readOnly value={link} aria-label="Lien d'invitation" />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void navigator.clipboard.writeText(link)}
                >
                  <Copy /> Copier
                </Button>
              </div>
            )}
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
