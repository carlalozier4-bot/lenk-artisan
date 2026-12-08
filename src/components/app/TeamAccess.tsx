import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, MessageCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  createInvitation,
  listTeam,
  removeMember,
  revokeInvitation,
  updateMemberPermissions,
} from "@/lib/team.functions";
import { PERMISSION_LABELS } from "@/lib/team";
import type { Company } from "@/types/btp";
import { PageHeader, Panel, DataTable } from "./ui";
import { fdate } from "@/lib/fmt";

/** Équipe & accès (dirigeant) : inviter un salarié, voir et retirer les accès. */
export function TeamAccess({ company }: { company: Company }) {
  const list = useServerFn(listTeam),
    invite = useServerFn(createInvitation),
    revoke = useServerFn(revokeInvitation),
    remove = useServerFn(removeMember),
    setPerms = useServerFn(updateMemberPermissions),
    qc = useQueryClient();
  const team = useQuery({
    queryKey: ["team", company.id],
    queryFn: () => list({ data: { companyId: company.id } }),
    retry: false,
  });
  const [employeeId, setEmployeeId] = useState(""),
    [link, setLink] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");

  async function run(action: () => Promise<unknown>, ok = "") {
    setBusy(true);
    setMessage("");
    try {
      await action();
      await qc.invalidateQueries({ queryKey: ["team", company.id] });
      if (ok) setMessage(ok);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setBusy(false);
    }
  }
  const loginUrl = typeof window === "undefined" ? "" : `${window.location.origin}/mon-espace`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Bonjour, voici ton accès à l’espace équipe de ${company.name} : ${link}\nPar la suite, tu te connectes ici : ${loginUrl}`)}`;

  return (
    <>
      <PageHeader
        pole={company.name}
        title="Équipe & accès"
        description="Donnez un accès à votre équipe d’accueil, de ménage et de maintenance : chacun voit ses interventions, les arrivées et les départs, jamais les prix, la comptabilité ni les dossiers de ses collègues."
      />
      {message && (
        <p role="status" className="mb-4 text-sm">
          {message}
        </p>
      )}
      {team.error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {team.error instanceof Error ? team.error.message : "Équipe indisponible"}
        </p>
      )}
      <Panel
        title="Donner un accès"
        subtitle="Choisissez sa fiche (créée dans Salariés), puis envoyez-lui le lien. Valable 7 jours, utilisable une seule fois."
      >
        <div className="space-y-3 p-4">
          {(team.data?.invitable.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune fiche disponible. Créez d’abord la personne dans « Salariés — dossiers RH ».
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <Label htmlFor="invite-employee">Salarié</Label>
                <select
                  id="invite-employee"
                  className="native-select"
                  value={employeeId}
                  onChange={(e) => {
                    setEmployeeId(e.target.value);
                    setLink("");
                  }}
                >
                  <option value="">Choisir…</option>
                  {team.data?.invitable.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                disabled={busy || !employeeId}
                onClick={() =>
                  run(async () => {
                    const r = await invite({
                      data: { companyId: company.id, employeeId, permissions: ["immo_collab"] },
                    });
                    setLink(r.link);
                  }, "Lien créé : copiez-le ou envoyez-le par WhatsApp.")
                }
              >
                Créer le lien d’invitation
              </Button>
            </div>
          )}
          {link && (
            <div className="space-y-2 rounded-md border p-3 text-sm">
              <p className="break-all font-mono text-xs">{link}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard?.writeText(link);
                    setMessage("Lien copié.");
                  }}
                >
                  <Copy />
                  Copier
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a href={whatsapp} target="_blank" rel="noreferrer">
                    <MessageCircle />
                    WhatsApp
                  </a>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Ce lien donne accès à l’espace de ce salarié : ne l’envoyez qu’à lui. Il n’est plus
                affiché si vous quittez la page, et créer un nouveau lien pour ce salarié annule le
                précédent.
              </p>
            </div>
          )}
          <div className="rounded-md bg-muted/50 p-3 text-sm">
            <p className="font-medium">
              Adresse de connexion de vos salariés (après leur première inscription)
            </p>
            <p className="mt-1 break-all font-mono text-xs">{loginUrl}</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={() => {
                void navigator.clipboard?.writeText(loginUrl);
                setMessage("Adresse copiée.");
              }}
            >
              <Copy />
              Copier
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              Conseil : sur son téléphone, le salarié peut « Ajouter à l’écran d’accueil » pour
              ouvrir son espace en un geste.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Droit donné par défaut : <strong>{PERMISSION_LABELS.immo_collab}</strong>. Reliez
            ensuite la personne à sa fiche dans « Salariés ».
          </p>
        </div>
      </Panel>
      <div className="mt-5" />
      <Panel title="Invitations en attente">
        <DataTable
          rows={team.data?.pending ?? []}
          cols={[
            {
              key: "e",
              label: "Salarié",
              render: (p) => <span className="font-medium">{p.employeeName}</span>,
            },
            { key: "x", label: "Expire le", render: (p) => fdate(p.expiresAt.slice(0, 10)) },
            {
              key: "a",
              label: "",
              render: (p) => (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => revoke({ data: { companyId: company.id, invitationId: p.id } }),
                      "Invitation annulée.",
                    )
                  }
                >
                  Annuler
                </Button>
              ),
            },
          ]}
        />
      </Panel>
      <div className="mt-5" />
      <Panel title="Personnes ayant un accès">
        <DataTable
          rows={team.data?.members ?? []}
          cols={[
            {
              key: "n",
              label: "Salarié",
              render: (m) => <span className="font-medium">{m.employeeName || "—"}</span>,
            },
            { key: "m", label: "E-mail", render: (m) => m.email },
            {
              key: "p",
              label: "Droits",
              render: (m) => (
                <div className="space-y-1">
                  {(["immo_collab", "final_validator"] as const).map((perm) => (
                    <label key={perm} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={m.permissions.includes(perm)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...m.permissions, perm]
                            : m.permissions.filter((x) => x !== perm);
                          if (next.length === 0) {
                            setMessage("Gardez au moins un droit, ou retirez l’accès.");
                            return;
                          }
                          void run(
                            () =>
                              setPerms({
                                data: { companyId: company.id, memberId: m.id, permissions: next },
                              }),
                            "Droits mis à jour.",
                          );
                        }}
                      />
                      {PERMISSION_LABELS[perm]}
                    </label>
                  ))}
                </div>
              ),
            },
            {
              key: "a",
              label: "",
              render: (m) => (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Retirer l’accès de ${m.employeeName || m.email} ? Ses dossiers restent enregistrés.`,
                      )
                    )
                      void run(
                        () => remove({ data: { companyId: company.id, memberId: m.id } }),
                        "Accès retiré.",
                      );
                  }}
                >
                  <Trash2 />
                  Retirer l’accès
                </Button>
              ),
            },
          ]}
        />
      </Panel>
    </>
  );
}
