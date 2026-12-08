import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Panel } from "./ui";
import { BuyVoiceCommands } from "./BuyVoiceCommands";
import { BuyAiCredits, CARRY_OVER_NOTE } from "./BuyAiCredits";
import { getAiQuota } from "@/lib/business-ai.functions";
import { getChatStatus } from "@/lib/assistant.functions";
import { getFiscalAdvisorStatus } from "@/lib/fiscal-advisor.functions";
import { BuyFiscalQuestions } from "./BuyFiscalQuestions";
import { getAnalysisOverview } from "@/lib/ledger-analysis.functions";
import { getImportStatus } from "@/lib/ledger.functions";
import { getVoiceStatus } from "@/lib/voice.functions";
import { VOICE_COMMAND_KEYS, remainingFree, type VoiceStatus } from "@/lib/voice";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

function Tool({ name, what, where, counter, reserve }: { name: string; what: string; where: ReactNode; counter: ReactNode; reserve?: ReactNode }) {
  return (
    <div className="rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold">{name}</h3>
        <span className="text-xs text-muted-foreground">{where}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{what}</p>
      <p className="mt-3 text-sm font-medium tabular">{counter}</p>
      {reserve && <p className="mt-1 text-xs text-muted-foreground">{reserve}</p>}
    </div>
  );
}

/** Un panneau pour tout l'IA : chaque outil a son propre compteur (inclus du mois, utilisé, réserve achetée). Rien n'est mélangé entre outils. */
export function AiToolsOverview({ companyId }: { companyId: string }) {
  const quotaFn = useServerFn(getAiQuota), chatFn = useServerFn(getChatStatus), anaFn = useServerFn(getAnalysisOverview), impFn = useServerFn(getImportStatus), voiceFn = useServerFn(getVoiceStatus), fiscalFn = useServerFn(getFiscalAdvisorStatus);
  const arg = { data: { companyId } };
  const quota = useQuery({ queryKey: ["ai-quota", companyId], queryFn: () => quotaFn(arg), retry: false });
  const chat = useQuery({ queryKey: ["chat-status", companyId], queryFn: () => chatFn(arg), retry: false });
  const fiscal = useQuery({ queryKey: ["fiscal-status", companyId], queryFn: () => fiscalFn(arg), retry: false });
  const ana = useQuery({ queryKey: ["analyses", companyId], queryFn: () => anaFn(arg), retry: false });
  const imp = useQuery({ queryKey: ["import-status", companyId], queryFn: () => impFn(arg), retry: false });
  const voice = useQuery({ queryKey: ["voice-status", companyId, "all"], queryFn: () => voiceFn({ data: { companyId, command: "client" as const } }), retry: false });
  const dash = <span className="text-muted-foreground">Compteur indisponible</span>;
  const reserve = (n: number, what: string, many?: string) => (n > 0 ? `${plural(n, what, many)} en réserve (achetée${n > 1 ? "s" : ""}, sans expiration)` : "Aucune réserve achetée");
  const f = fiscal.data, q = quota.data, c = chat.data, a = ana.data?.status, i = imp.data, v = voice.data as VoiceStatus | undefined;
  return (
    <div id="mes-outils-ia"><Panel title="Mes outils IA" subtitle="Chaque outil a son propre compteur : une lecture de justificatif ne consomme jamais une dictée, une analyse ou un message.">
      <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
        <Tool name="Lecture des justificatifs" what="L’IA lit une facture ou un ticket de dépense et pré-remplit la dépense." where={<Link to="/depenses" className="text-primary hover:underline">Dépenses</Link>}
          counter={q ? (q.unlimited ? `${q.used} lecture${q.used > 1 ? "s" : ""} ce mois-ci · illimitées` : `${Math.min(q.used, q.quota)} sur ${q.quota} incluses ce mois-ci`) : dash}
          reserve={q ? <>{reserve(q.credits, "lecture")}<br /><BuyAiCredits tool="receipts" /></> : undefined} />
        <Tool name="Import de relevés bancaires" what="L’IA lit les lignes d’un relevé PDF ou photo et les range dans le livre de comptes." where={<Link to="/livre-recettes" className="text-primary hover:underline">Livre de comptes</Link>}
          counter={i ? `${Math.min(i.used, i.included)} sur ${i.included} imports offerts à l’inscription` : dash} reserve={i ? <>{reserve(i.credits, "import supplémentaire", "imports supplémentaires")}<br /><BuyAiCredits tool="imports" /></> : undefined} />
        <Tool name="Analyse IA des relevés" what="L’IA classe les dépenses par poste et formule des remarques pour mieux gérer les comptes." where={<Link to="/livre-recettes" className="text-primary hover:underline">Livre de comptes</Link>}
          counter={a ? `${Math.min(a.used, a.free)} sur ${a.free} analyses offertes à l’inscription` : dash} reserve={a ? <>{reserve(a.credits, "analyse")}<br /><BuyAiCredits tool="analyses" /></> : undefined} />
        <Tool name="Assistant" what="La bulle de chat qui répond à vos questions sur votre activité et la réglementation." where="Bulle en bas de page"
          counter={c ? `${Math.min(c.used, c.free)} sur ${c.free} messages offerts ce mois-ci (4 à l’inscription, puis 2 par mois)` : dash} reserve={c ? <>{reserve(c.credits, "message")}<br /><BuyAiCredits tool="chat" /></> : undefined} />
        <div className="sm:col-span-2">
          <Tool name="Conseiller fiscal IA" what="Analyse et optimisation fiscale à partir de votre statut, de votre régime et de vos chiffres de l’année." where={<Link to="/app" search={{ demo: undefined }} className="text-primary hover:underline">Tableau de bord</Link>}
            counter={f ? `${Math.min(f.used, f.free)} sur ${f.free} question offerte ce mois-ci` : dash}
            reserve={f ? <><span>{reserve(f.credits, "question")}</span><br /><span className="font-medium text-foreground">Acheter plus de questions</span> <span>: 2 questions 3,90 € · 5 questions 7,90 € · 10 questions 16,90 €</span><BuyFiscalQuestions /></> : undefined} />
        </div>
        <div className="sm:col-span-2">
          <Tool name="Commandes vocales" what="Dicter un véhicule à entrer au livre de police, un nouveau client ou un devis. Une commande gratuite par mois et par type, puis les commandes achetées."
            where={<Link to="/livre-police" className="text-primary hover:underline">Livre de police</Link>}
            counter={v ? <span className="flex flex-wrap gap-x-5 gap-y-1">{VOICE_COMMAND_KEYS.map((k) => <span key={k}>{{ client: "Nouveau client", report: "Véhicule dicté", quote: "Devis" }[k]} : {plural(remainingFree(v[k]), "commande")} restante{remainingFree(v[k]) > 1 ? "s" : ""}</span>)}</span> : dash}
            reserve={<BuyVoiceCommands companyId={companyId} />} />
        </div>
      </div>
      <p className="border-t px-5 py-3 text-xs text-muted-foreground sm:px-6">{CARRY_OVER_NOTE}</p>
    </Panel></div>
  );
}
