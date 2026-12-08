import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listBusiness } from "@/lib/btp.functions";
import { regimeKind } from "@/lib/trade-profile";
import { PageHeader } from "./ui";
import { ReportsReview } from "./ReportsReview";
import { VoiceReport } from "./VoiceReport";
import type { Company } from "@/types/btp";

/** Page « Comptes rendus » du dirigeant : dicter le sien, valider ceux de l'équipe (corriger, publier au client VIP ou refuser). */
export function ReportsWorkspace({ company }: { company: Company }) {
  const list = useServerFn(listBusiness);
  const projects = useQuery({ queryKey: ["business", company.id, "projects"], queryFn: () => list({ data: { companyId: company.id, table: "projects" } }) });
  const kind = regimeKind(company.tax_regime);
  return (
    <>
      <PageHeader pole={company.name} title="Comptes rendus de chantier" description={kind === "micro" || kind === "ei"
        ? "Vous êtes votre propre validateur : dictez ou écrivez votre compte rendu, relisez-le, puis publiez-le dans l’espace de votre client VIP. Si vous travaillez avec des extras ou sous-traitants, leurs comptes rendus arrivent ici pour que vous les validiez."
        : "Les comptes rendus des salariés, extras et sous-traitants arrivent ici. Le responsable d’équipe désigné les valide d’abord ; sans responsable, c’est la direction. Vous pouvez corriger le texte avant de le publier dans l’espace du client VIP."} />
      <div className="space-y-5">
        <VoiceReport companyId={company.id} ownerMode projects={(projects.data ?? []).map((p) => ({ id: p.id, name: p.name }))} />
        <ReportsReview companyId={company.id} />
      </div>
    </>
  );
}
