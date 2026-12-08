import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supportMailto } from "@/lib/support";
import type { Company } from "@/types/btp";

/**
 * Remplace le bouton « Enregistrer » une fois les informations validées définitivement : bouton verrouillé (cadenas) et, à côté,
 * « Contacter le support » (toute modification passe par le support, sur justificatif).
 */
export function LockedSaveButton({ company, label = "Verrouillé" }: { company: Pick<Company, "name" | "siret">; label?: string }) {
  const href = supportMailto(company);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" disabled aria-label={`${label} : informations validées définitivement`}><Lock />{label}</Button>
      {href ? <Button asChild variant="secondary"><a href={href}>Contacter le support</a></Button> : null}
      <span className="text-xs text-muted-foreground">Pour toute modification, contactez le support et fournissez un justificatif.</span>
    </div>
  );
}
