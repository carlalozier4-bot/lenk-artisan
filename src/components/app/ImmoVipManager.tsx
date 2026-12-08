import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Mail, MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { createVipLink, emailVipLink, listVipLinks, updateVipLink } from "@/lib/immo-vip.functions";
import { inviteOwner } from "@/lib/immo-owner-account.functions";
import {
  inviteClient,
  listClientAccess,
  setClientAccess,
} from "@/lib/immo-client-account.functions";
import { listImmo } from "@/lib/immo.functions";
import { VIP_KIND_LABEL, type VipKind } from "@/lib/immo-vip";
import type { Row } from "@/lib/immo";
import type { Company } from "@/types/btp";

const day = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString("fr-FR") : "—");
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

/** Espaces VIP : liens privés de suivi pour vendeurs, bailleurs et acquéreurs. */
export function ImmoVipManager({ company }: { company: Company }) {
  const list = useServerFn(listVipLinks),
    immo = useServerFn(listImmo),
    create = useServerFn(createVipLink),
    update = useServerFn(updateVipLink),
    sendMail = useServerFn(emailVipLink),
    qc = useQueryClient();
  const links = useQuery({
    queryKey: ["immo-vip", company.id],
    queryFn: () => list({ data: { companyId: company.id } }),
  });
  const refs = useQuery({
    queryKey: ["immo-vip-refs", company.id],
    queryFn: async () => ({
      mandates: await immo({ data: { table: "immo_mandates", companyId: company.id } }),
      opps: await immo({ data: { table: "immo_opportunities", companyId: company.id } }),
      leases: await immo({ data: { table: "immo_leases", companyId: company.id } }),
      props: await immo({ data: { table: "immo_properties", companyId: company.id } }),
    }),
  });
  const [open, setOpen] = useState(false),
    [kind, setKind] = useState<VipKind>("vendeur"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [created, setCreated] = useState<{
      url: string;
      name: string;
      token: string;
      to: string;
    } | null>(null),
    [mailBusy, setMailBusy] = useState(false),
    [msgEdit, setMsgEdit] = useState<Row | null>(null),
    [notice, setNotice] = useState(""),
    inviteOwnerFn = useServerFn(inviteOwner),
    inviteClientFn = useServerFn(inviteClient),
    listClients = useServerFn(listClientAccess),
    setClientFn = useServerFn(setClientAccess);
  const clients = useQuery({
    queryKey: ["immo-client-access", company.id],
    queryFn: () => listClients({ data: { companyId: company.id } }),
  });
  const mandates = refs.data?.mandates ?? [],
    opps = refs.data?.opps ?? [],
    leases = refs.data?.leases ?? [],
    props = refs.data?.props ?? [];
  const owners = [...new Set(props.map((p) => String(p.owner_name ?? "")).filter(Boolean))].sort();
  const rows = links.data ?? [];
  const now = Date.now();
  const active = rows.filter(
    (r) => !cell(r, "revoked_at") && new Date(String(cell(r, "expires_at"))).getTime() > now,
  );
  const target = (r: Row) =>
    cell(r, "owner_name")
      ? String(cell(r, "owner_name"))
      : cell(r, "lease_id")
        ? `Bail ${leases.find((l) => l.id === cell(r, "lease_id"))?.tenant_name ?? ""}`
        : cell(r, "opportunity_id")
          ? `${opps.find((o) => o.id === cell(r, "opportunity_id"))?.prospect_name ?? "Affaire"}`
          : String(mandates.find((m) => m.id === r.mandate_id)?.ref ?? "Mandat");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      g = (k: string) => String(f.get(k) ?? "");
    setBusy(true);
    setError("");
    try {
      if (kind === "proprietaire") {
        const inv = await inviteOwnerFn({
          data: {
            companyId: company.id,
            ownerName: g("target"),
            origin: window.location.origin,
            send: true,
          },
        });
        setOpen(false);
        setNotice(
          inv.emailed
            ? `Invitation envoyée à ${inv.email}. Le propriétaire crée son mot de passe, règle son accès (tarif et lien à régler dans Biens gérés → Espace propriétaire) puis se connecte sur /espace-proprietaire.`
            : `Envoi automatique impossible : transmettez ce lien à ${inv.email} : ${inv.link}`,
        );
        return;
      }
      if (
        (kind === "vendeur" || kind === "bailleur" || kind === "acquereur") &&
        g("email").trim() &&
        f.get("preview") !== "on"
      ) {
        const inv = await inviteClientFn({
          data: {
            companyId: company.id,
            kind,
            refId: g("target"),
            clientName: g("name"),
            email: g("email"),
            origin: window.location.origin,
            send: true,
          },
        });
        setOpen(false);
        setNotice(
          inv.emailed
            ? `Invitation envoyée à ${inv.email}. Le client crée son mot de passe puis se connecte sur /espace-client.`
            : `Envoi automatique impossible : transmettez ce lien à ${inv.email} : ${inv.link}`,
        );
        await qc.invalidateQueries({ queryKey: ["immo-client-access", company.id] });
        return;
      }
      const r = await create({
        data: {
          companyId: company.id,
          kind,
          ...(kind === "acquereur"
            ? { opportunityId: g("target") }
            : kind === "locataire"
              ? { leaseId: g("target") }
              : { mandateId: g("target") }),
          preview: f.get("preview") === "on",
          clientName: g("name"),
          message: g("message"),
          months: Number(g("months")) || 6,
        },
      });
      const url = `${window.location.origin}/suivi#${r.token}`;
      setCreated({ url, name: g("name"), token: r.token, to: "" });
      if (f.get("preview") === "on") window.open(url, "_blank", "noopener");
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["immo-vip", company.id] });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  async function emailLink() {
    if (!created) return;
    setNotice("");
    setMailBusy(true);
    try {
      await sendMail({
        data: {
          companyId: company.id,
          token: created.token,
          to: created.to,
          origin: window.location.origin,
        },
      });
      setNotice(`E-mail envoyé à ${created.to}.`);
    } catch (e) {
      setNotice(
        `${errMsg(e)} Utilisez « Copier » ou « WhatsApp » pour transmettre le lien à la main.`,
      );
    } finally {
      setMailBusy(false);
    }
  }
  async function act(fn: () => Promise<unknown>, done: string) {
    setNotice("");
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ["immo-vip", company.id] });
      setNotice(done);
    } catch (e) {
      setNotice(errMsg(e));
    }
  }

  return (
    <>
      <PageHeader
        pole="Pipeline & Ventes"
        title="Espaces VIP"
        description="Un lien privé pour que vos vendeurs, bailleurs, acquéreurs et propriétaires suivent leur dossier : visites et retours anonymisés, offres, étapes jusqu'à l'acte, loyers, travaux, comptes rendus de gestion (PDF). Les locataires ont leur propre espace, depuis « Baux ». Cochez « Aperçu test » pour voir vous-même le rendu."
        actions={
          <Button
            onClick={() => {
              setError("");
              setOpen(true);
            }}
          >
            <Plus />
            Créer un espace VIP
          </Button>
        }
      />
      {notice && (
        <p role="status" className="mb-4 text-sm">
          {notice}
        </p>
      )}
      <KpiGrid>
        <Kpi label="Espaces actifs" value={String(active.length)} tone="success" />
        <Kpi
          label="Vendeurs & bailleurs"
          value={String(active.filter((r) => r.kind !== "acquereur").length)}
        />
        <Kpi
          label="Acquéreurs"
          value={String(active.filter((r) => r.kind === "acquereur").length)}
        />
        <Kpi
          label="Consultés cette semaine"
          value={String(
            active.filter(
              (r) =>
                cell(r, "last_seen_at") &&
                now - new Date(String(cell(r, "last_seen_at"))).getTime() < 7 * 86_400_000,
            ).length,
          )}
          tone="info"
        />
      </KpiGrid>
      {created && (
        <Panel title={`Lien de ${created.name}`} className="mb-6">
          <div className="space-y-2 p-4 text-sm">
            <p className="break-all font-mono text-xs">{created.url}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="email"
                aria-label="E-mail du destinataire"
                placeholder="E-mail du destinataire"
                className="w-64"
                value={created.to}
                onChange={(e) => setCreated({ ...created, to: e.target.value })}
              />
              <Button
                size="sm"
                disabled={mailBusy || !created.to.includes("@")}
                onClick={() => void emailLink()}
              >
                <Mail />
                {mailBusy ? "Envoi…" : "Envoyer par e-mail"}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(created.url);
                  setNotice("Lien copié.");
                }}
              >
                <Copy />
                Copier
              </Button>
              <Button size="sm" variant="outline" asChild>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Bonjour, voici votre espace privé pour suivre votre dossier avec ${company.name} : ${created.url}`)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle />
                  WhatsApp
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Ce lien n'est affiché qu'une fois : envoyez-le maintenant, uniquement à ce client.
              Vous pourrez le révoquer à tout moment.
            </p>
          </div>
        </Panel>
      )}
      <Panel title={`${rows.length} espace(s)`}>
        {links.isPending ? (
          <p role="status" className="p-4 text-sm">
            Chargement…
          </p>
        ) : links.error ? (
          <p role="alert" className="p-4 text-sm">
            {errMsg(links.error)}
          </p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucun espace VIP. Créez-en un pour votre prochain mandat exclusif.
          </p>
        ) : (
          <DataTable
            rows={rows}
            cols={[
              {
                key: "k",
                label: "Type",
                render: (r) => VIP_KIND_LABEL[r.kind as VipKind] ?? String(r.kind),
              },
              {
                key: "c",
                label: "Client",
                render: (r) => (
                  <span className="font-medium">{String(cell(r, "client_name"))}</span>
                ),
              },
              { key: "d", label: "Dossier", render: (r) => target(r) },
              { key: "s", label: "Dernière visite", render: (r) => day(cell(r, "last_seen_at")) },
              { key: "e", label: "Expire le", render: (r) => day(cell(r, "expires_at")) },
              {
                key: "st",
                label: "Statut",
                render: (r) =>
                  cell(r, "revoked_at") ? (
                    <Status tone="neutral">Révoqué</Status>
                  ) : new Date(String(cell(r, "expires_at"))).getTime() < now ? (
                    <Status tone="neutral">Expiré</Status>
                  ) : (
                    <Status tone="success">Actif</Status>
                  ),
              },
              {
                key: "a",
                label: "",
                render: (r) =>
                  cell(r, "revoked_at") ? null : (
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => setMsgEdit(r)}>
                        Message
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          if (window.confirm("Révoquer ce lien ? Le client n'y aura plus accès."))
                            void act(
                              () =>
                                update({ data: { companyId: company.id, id: r.id, revoke: true } }),
                              "Lien révoqué.",
                            );
                        }}
                      >
                        Révoquer
                      </Button>
                    </div>
                  ),
              },
            ]}
          />
        )}
      </Panel>
      {(clients.data ?? []).length > 0 && (
        <Panel
          title="Espaces avec compte (vendeurs, bailleurs, acquéreurs)"
          subtitle="Comptes créés par vos clients à partir de votre invitation. Couper un accès le ferme immédiatement, sans supprimer le dossier."
        >
          <DataTable
            rows={clients.data ?? []}
            cols={[
              { key: "n", label: "Client", render: (r) => r.client_name },
              { key: "k", label: "Espace", render: (r) => VIP_KIND_LABEL[r.kind] },
              { key: "c", label: "Créé le", render: (r) => day(r.created_at) },
              {
                key: "s",
                label: "État",
                render: (r) => (
                  <Status tone={r.revoked_at ? "neutral" : "success"}>
                    {r.revoked_at ? "Coupé" : "Actif"}
                  </Status>
                ),
              },
              {
                key: "a",
                label: "",
                render: (r) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void act(
                        async () => {
                          await setClientFn({
                            data: { companyId: company.id, id: r.id, revoked: !r.revoked_at },
                          });
                          await qc.invalidateQueries({
                            queryKey: ["immo-client-access", company.id],
                          });
                        },
                        r.revoked_at ? "Accès rétabli." : "Accès coupé.",
                      )
                    }
                  >
                    {r.revoked_at ? "Rétablir" : "Couper l'accès"}
                  </Button>
                ),
              },
            ]}
          />
        </Panel>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Créer un espace VIP</DialogTitle>
            <DialogDescription>
              Le client verra uniquement son dossier : aucun nom de visiteur ni d'autre client n'est
              affiché.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <fieldset className="flex flex-wrap gap-4 text-sm">
              <legend className="mb-1 text-sm font-medium">Pour qui ?</legend>
              {(["vendeur", "bailleur", "acquereur", "proprietaire"] as VipKind[]).map((k) => (
                <label key={k} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="kind"
                    checked={kind === k}
                    onChange={() => setKind(k)}
                  />
                  {VIP_KIND_LABEL[k]}
                </label>
              ))}
            </fieldset>
            <div>
              <Label htmlFor="vip-t">
                {kind === "acquereur"
                  ? "Affaire (acquéreur)"
                  : kind === "locataire"
                    ? "Bail du locataire"
                    : kind === "proprietaire"
                      ? "Propriétaire"
                      : "Mandat"}{" "}
                *
              </Label>
              <select id="vip-t" name="target" required className="native-select mt-1 w-full">
                <option value="">Choisir…</option>
                {kind === "locataire"
                  ? leases.map((l) => (
                      <option key={l.id} value={l.id}>
                        {String(l.tenant_name)}
                      </option>
                    ))
                  : kind === "proprietaire"
                    ? owners.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))
                    : kind === "acquereur"
                      ? opps
                          .filter((o) => o.status === "En cours" || o.status === "Gagné / Conclu")
                          .map((o) => (
                            <option key={o.id} value={o.id}>
                              {String(o.prospect_name)} · {String(o.ref)}
                            </option>
                          ))
                      : mandates
                          .filter(
                            (m) =>
                              (kind === "bailleur") ===
                              /Location|Gestion/.test(String(m.mandate_type)),
                          )
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {String(m.ref)} · {String(m.seller_name || "")} ·{" "}
                              {String(m.city || "")}
                            </option>
                          ))}
              </select>
            </div>
            <div>
              <Label htmlFor="vip-n">Nom affiché du client *</Label>
              <Input
                id="vip-n"
                name="name"
                required
                className="mt-1"
                placeholder="Famille Durand"
              />
            </div>
            {(kind === "vendeur" || kind === "bailleur" || kind === "acquereur") && (
              <div>
                <Label htmlFor="vip-e">
                  E-mail du client (pour créer son espace avec mot de passe)
                </Label>
                <Input
                  id="vip-e"
                  name="email"
                  type="email"
                  className="mt-1"
                  placeholder="client@exemple.fr"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Renseigné : le client reçoit une invitation, crée son mot de passe et accède à son
                  espace sans limite de durée (vous pouvez le couper à tout moment). Vide : lien
                  privé classique avec durée d'accès.
                </p>
              </div>
            )}
            <div>
              <Label htmlFor="vip-m">Message de l'agence (facultatif)</Label>
              <Textarea
                id="vip-m"
                name="message"
                rows={3}
                className="mt-1"
                placeholder="Bonjour, voici le suivi de la vente de votre maison. Je vous appelle chaque vendredi…"
              />
            </div>
            <label className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
              <input type="checkbox" name="preview" className="mt-1" />
              <span>
                <strong>Aperçu test pour moi</strong> : crée un lien valable 7 jours et l'ouvre pour
                que vous voyiez exactement ce que verra le client.
              </span>
            </label>
            <div>
              <Label htmlFor="vip-d">Durée d'accès</Label>
              <select
                id="vip-d"
                name="months"
                defaultValue="6"
                className="native-select mt-1 w-full"
              >
                <option value="3">3 mois</option>
                <option value="6">6 mois</option>
                <option value="12">12 mois</option>
              </select>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Création…" : "Créer le lien"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={msgEdit !== null} onOpenChange={(o) => !o && setMsgEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Message affiché au client</DialogTitle>
            <DialogDescription>
              Un mot sur l'avancement, le prochain rendez-vous, un conseil.
            </DialogDescription>
          </DialogHeader>
          {msgEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const m = String(new FormData(e.currentTarget).get("message") ?? "");
                void act(
                  () => update({ data: { companyId: company.id, id: msgEdit.id, message: m } }),
                  "Message mis à jour.",
                );
                setMsgEdit(null);
              }}
              className="space-y-3"
            >
              <Textarea
                name="message"
                rows={5}
                defaultValue={String(cell(msgEdit, "message") ?? "")}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setMsgEdit(null)}>
                  Annuler
                </Button>
                <Button type="submit">Enregistrer</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

const cell = (r: Row, k: string) => (r as Record<string, unknown>)[k];
