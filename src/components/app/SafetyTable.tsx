import { Button } from "@/components/ui/button";
import { DataTable, Status } from "./ui";
import { fdate } from "@/lib/fmt";
import type { CheckState, SafetyRow } from "@/lib/employee-safety";

const TONE: Record<CheckState, "danger" | "warning" | "success" | "neutral"> = { depasse: "danger", bientot: "warning", ok: "success", a_planifier: "neutral" };
const dash = (v: string | null | undefined) => (v ? v : "—");

/** « Sécurité : un tableau par salarié » : identité, titre, avis médical, EPI, norme CE, suivi des échéances et émargement. */
export function SafetyTable({ rows, showName = true, onEdit, onSign, onRemove, confirmId }: {
  rows: SafetyRow[]; showName?: boolean;
  onEdit?: (r: SafetyRow) => void; onSign?: (r: SafetyRow) => void; onRemove?: (r: SafetyRow) => void; confirmId?: string;
}) {
  const cols = [
    ...(showName ? [{ key: "name", label: "Nom", render: (r: SafetyRow) => <span className="font-medium">{r.name}</span> }] : []),
    { key: "trade", label: "Corps de métier", render: (r: SafetyRow) => dash(r.trade) },
    { key: "title", label: "Titre d’habilitation", render: (r: SafetyRow) => dash(r.item?.habilitation_title) },
    { key: "med", label: "Avis médical", render: (r: SafetyRow) => r.medical },
    { key: "epi", label: "Équipement EPI attribué", render: (r: SafetyRow) => dash(r.item?.epi_name) },
    { key: "ce", label: "Norme CE", render: (r: SafetyRow) => dash(r.item?.ce_standard) },
    { key: "exp", label: "Échéance du titre", render: (r: SafetyRow) => r.title && r.item ? <span className="inline-flex items-center gap-2">{r.item.habilitation_expires_on ? fdate(r.item.habilitation_expires_on) : "Sans limite"}{r.item.habilitation_expires_on && <Status tone={TONE[r.title.state]}>{r.title.label}</Status>}</span> : "—" },
    { key: "vgp", label: "Prochaine VGP EPI", render: (r: SafetyRow) => r.vgp && r.item?.epi_next_check_on ? fdate(r.item.epi_next_check_on) : "—" },
    { key: "days", label: "Jours restants", align: "right" as const, render: (r: SafetyRow) => r.vgp && r.vgp.days !== null ? `${r.vgp.days} j` : "—" },
    { key: "state", label: "Statut du contrôle VGP", render: (r: SafetyRow) => r.vgp ? <Status tone={TONE[r.vgp.state]}>{r.vgp.label}</Status> : "—" },
    { key: "sign", label: "Émargement", render: (r: SafetyRow) => !r.item ? <Status tone="neutral">À compléter</Status> : r.signed ? <Status tone="success">{r.item.signed_via === "espace" ? "Signé par le salarié" : "Signé (papier)"}{r.item.signed_on ? ` le ${fdate(r.item.signed_on)}` : ""}</Status> : <Status tone="warning">Non signé</Status> },
    ...(onEdit ? [{ key: "act", label: "", render: (r: SafetyRow) => r.item ? (
      <span className="inline-flex gap-1">
        <Button size="sm" variant="outline" onClick={() => onEdit(r)}>Modifier</Button>
        {onSign && r.item.signed_via !== "espace" && <Button size="sm" variant="outline" onClick={() => onSign(r)}>{r.signed ? "Retirer la signature" : "Marquer signé"}</Button>}
        {onRemove && <Button size="sm" variant={confirmId === r.item.id ? "destructive" : "outline"} onClick={() => onRemove(r)}>{confirmId === r.item.id ? "Confirmer la suppression" : "Supprimer"}</Button>}
      </span>
    ) : null }] : []),
  ];
  return <DataTable rows={rows} cols={cols} />;
}
