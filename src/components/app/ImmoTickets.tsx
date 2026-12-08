import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Kpi, KpiGrid, Panel, Status } from "./ui";
import { OwnerAlerts } from "./OwnerAlerts";
import {
  getTicketFileUrl,
  listTickets,
  updateTicket,
  type TicketRow,
} from "@/lib/immo-tenant.functions";
import { requestOwnerQuote } from "@/lib/immo-owner.functions";
import type { Company } from "@/types/btp";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");
const tone = (p: string) => (p === "Urgente" ? "danger" : p === "Basse" ? "neutral" : "warning");
const statusTone = (s: string) =>
  s === "Résolu" ? "success" : s === "Refusé" ? "neutral" : s === "Nouveau" ? "danger" : "info";

/** Tickets d'intervention ouverts par les locataires : à valider, suivre, clore. */
export function ImmoTickets({ company }: { company: Company }) {
  const list = useServerFn(listTickets),
    update = useServerFn(updateTicket),
    quote = useServerFn(requestOwnerQuote),
    fileUrl = useServerFn(getTicketFileUrl),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["immo-tickets", company.id],
    queryFn: () => list({ data: { companyId: company.id } }),
  });
  const [msg, setMsg] = useState(""),
    [open, setOpen] = useState<string | null>(null),
    [note, setNote] = useState(""),
    [qAmount, setQAmount] = useState(""),
    [qLabel, setQLabel] = useState("");
  const rows = q.data ?? [];
  async function setStatus(t: TicketRow, status: "Validé" | "En cours" | "Résolu" | "Refusé") {
    setMsg("");
    try {
      const r = await update({
        data: { companyId: company.id, id: t.id, status, note: note || t.agency_note },
      });
      setMsg(
        r.expenseCreated
          ? "Ticket validé : une ligne a été créée dans « Travaux des biens » (montant à compléter)."
          : `Ticket passé en « ${status} ».`,
      );
      setNote("");
      await qc.invalidateQueries({ queryKey: ["immo-tickets", company.id] });
      await qc.invalidateQueries({ queryKey: ["owner-alerts", company.id] });
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  async function sendQuote(t: TicketRow) {
    setMsg("");
    const amount = Number(qAmount.replace(",", "."));
    if (!(amount > 0) || qLabel.trim().length < 2) {
      setMsg("Indiquez le montant du devis et l'entreprise ou la nature des travaux.");
      return;
    }
    try {
      await quote({ data: { companyId: company.id, id: t.id, amount, label: qLabel.trim() } });
      setMsg("Devis envoyé : le propriétaire peut l'accepter ou le refuser dans son espace.");
      setQAmount("");
      setQLabel("");
      await qc.invalidateQueries({ queryKey: ["immo-tickets", company.id] });
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  async function openFile(t: TicketRow, path: string) {
    try {
      const r = await fileUrl({ data: { companyId: company.id, ticketId: t.id, path } });
      window.open(r.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  return (
    <div>
      <PageHeader
        pole="Location & Gestion locative"
        title="Tickets d'intervention"
        description="Problèmes signalés par vos locataires depuis leur espace. Chaque ticket crée une alerte « à valider » ; une fois validé, il alimente « Travaux des biens »."
      />
      <OwnerAlerts companyId={company.id} />
      <KpiGrid>
        <Kpi
          label="À valider"
          value={String(rows.filter((r) => r.status === "Nouveau").length)}
          tone="danger"
        />
        <Kpi
          label="En cours"
          value={String(
            rows.filter((r) => r.status === "Validé" || r.status === "En cours").length,
          )}
          tone="info"
        />
        <Kpi
          label="Urgents ouverts"
          value={String(
            rows.filter(
              (r) => r.priority === "Urgente" && r.status !== "Résolu" && r.status !== "Refusé",
            ).length,
          )}
          tone="warning"
        />
        <Kpi
          label="Résolus"
          value={String(rows.filter((r) => r.status === "Résolu").length)}
          tone="success"
        />
      </KpiGrid>
      {msg && (
        <p role="status" className="mb-3 rounded bg-muted px-3 py-2 text-sm">
          {msg}
        </p>
      )}
      <Panel title="Tickets">
        {q.isPending && <p role="status">Chargement…</p>}
        {q.error && <p role="alert">{errMsg(q.error)}</p>}
        {!q.isPending && !rows.length && (
          <p className="p-4 text-sm text-muted-foreground">
            Aucun ticket. Invitez un locataire depuis « Baux » (bouton « Espace locataire ») : il
            pourra en ouvrir depuis son espace.
          </p>
        )}
        <ul className="divide-y">
          {rows.map((t) => (
            <li key={t.id} className="p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong>{t.subject}</strong> <Status tone={tone(t.priority)}>{t.priority}</Status>{" "}
                  <Status tone={statusTone(t.status)}>{t.status}</Status>
                  <div className="text-muted-foreground">
                    {t.tenant_name} · {t.address || "bien non relié"} · {t.type} ·{" "}
                    {new Date(t.created_at).toLocaleDateString("fr-FR")}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOpen(open === t.id ? null : t.id);
                    setNote(t.agency_note);
                  }}
                >
                  {open === t.id ? "Fermer" : "Ouvrir"}
                </Button>
              </div>
              {open === t.id && (
                <div className="mt-3 space-y-3 rounded-md bg-muted/40 p-3">
                  {t.description && <p className="whitespace-pre-wrap">{t.description}</p>}
                  <p>
                    <strong>Disponibilités du locataire :</strong>{" "}
                    {t.availability || "non précisées"}
                  </p>
                  {(t.photo_paths.length > 0 || t.doc_paths.length > 0) && (
                    <div className="flex flex-wrap gap-2">
                      {t.photo_paths.map((p, i) => (
                        <Button
                          key={p}
                          size="sm"
                          variant="outline"
                          onClick={() => void openFile(t, p)}
                        >
                          Photo {i + 1}
                        </Button>
                      ))}
                      {t.doc_paths.map((p, i) => (
                        <Button
                          key={p}
                          size="sm"
                          variant="outline"
                          onClick={() => void openFile(t, p)}
                        >
                          Document {i + 1}
                        </Button>
                      ))}
                    </div>
                  )}
                  <Input
                    aria-label="Réponse au locataire"
                    placeholder="Note / réponse visible par le locataire"
                    value={note}
                    maxLength={1000}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    {t.status === "Nouveau" && (
                      <Button size="sm" onClick={() => void setStatus(t, "Validé")}>
                        Valider (→ Travaux des biens)
                      </Button>
                    )}
                    {(t.status === "Validé" || t.status === "Nouveau") && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void setStatus(t, "En cours")}
                      >
                        Intervention en cours
                      </Button>
                    )}
                    {t.status !== "Résolu" && t.status !== "Refusé" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void setStatus(t, "Résolu")}
                      >
                        Marquer résolu
                      </Button>
                    )}
                    {t.status === "Nouveau" && (
                      <Button size="sm" variant="ghost" onClick={() => void setStatus(t, "Refusé")}>
                        Refuser
                      </Button>
                    )}
                  </div>
                  <div className="space-y-2 rounded-md border bg-background p-3">
                    <strong>Accord du propriétaire sur un devis</strong>
                    {t.owner_decision && (
                      <p>
                        Devis de {t.quote_amount} € ({t.quote_label}) :{" "}
                        <strong>
                          {t.owner_decision === "en_attente"
                            ? "en attente de réponse"
                            : t.owner_decision === "accepte"
                              ? "accepté"
                              : "refusé"}
                        </strong>
                        {t.owner_comment ? ` — « ${t.owner_comment} »` : ""}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Input
                        aria-label="Montant du devis (€)"
                        placeholder="Montant TTC (€)"
                        className="w-40"
                        inputMode="decimal"
                        value={qAmount}
                        onChange={(e) => setQAmount(e.target.value)}
                      />
                      <Input
                        aria-label="Entreprise ou nature des travaux"
                        placeholder="Entreprise / travaux"
                        className="min-w-48 flex-1"
                        maxLength={300}
                        value={qLabel}
                        onChange={(e) => setQLabel(e.target.value)}
                      />
                      <Button size="sm" variant="outline" onClick={() => void sendQuote(t)}>
                        {t.owner_decision ? "Renvoyer un devis" : "Demander l'accord"}
                      </Button>
                    </div>
                  </div>
                  {t.expense_id && (
                    <p className="text-xs text-muted-foreground">
                      Ligne créée dans « Travaux des biens » : complétez le montant et le
                      fournisseur là-bas.
                    </p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
