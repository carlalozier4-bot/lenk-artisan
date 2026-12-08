import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getCompany } from "@/lib/btp.functions";
import { countPendingProposals } from "@/lib/proposals.functions";
import { countPendingReports } from "@/lib/reports.functions";
import { countPendingQuotes } from "@/lib/quote-proposals.functions";
import { PendingQuotes } from "./QuoteProposals";
import { PendingWaivers } from "./PendingWaivers";
import { listVoiceWaivers } from "@/lib/voice-credits.functions";
import { PendingClients } from "./ClientProposals";
import { ReportsReview } from "./ReportsReview";

/** Notification en haut de page : éléments en attente de validation (nouveaux clients, devis, comptes rendus de journée). */
export function PendingBell() {
  const readCompany = useServerFn(getCompany), countFn = useServerFn(countPendingProposals), countReportsFn = useServerFn(countPendingReports), countQuotesFn = useServerFn(countPendingQuotes), waiversFn = useServerFn(listVoiceWaivers);
  const company = useQuery({ queryKey: ["company"], queryFn: () => readCompany(), retry: false });
  const id = company.data?.id;
  const count = useQuery({ queryKey: ["pending-count", id], queryFn: () => countFn({ data: { companyId: id as string } }), enabled: Boolean(id), refetchInterval: 30_000, retry: false });
  const reports = useQuery({ queryKey: ["pending-count", "reports", id], queryFn: () => countReportsFn({ data: { companyId: id as string } }), enabled: Boolean(id), refetchInterval: 30_000, retry: false });
  const quotes = useQuery({ queryKey: ["pending-count", "quotes", id], queryFn: () => countQuotesFn({ data: { companyId: id as string } }), enabled: Boolean(id), refetchInterval: 30_000, retry: false });
  const waivers = useQuery({ queryKey: ["voice-waivers"], queryFn: () => waiversFn(), enabled: Boolean(id), refetchInterval: 30_000, retry: false });
  const [open, setOpen] = useState(false);
  if (!id) return null;
  const n = (count.data ?? 0) + (reports.data ?? 0) + (quotes.data ?? 0) + (waivers.data?.length ?? 0);
  return (
    <>
      <Button size="sm" variant={n > 0 ? "default" : "ghost"} className="relative gap-1.5" onClick={() => setOpen(true)} aria-label={n > 0 ? `${n} élément${n > 1 ? "s" : ""} à valider` : "Éléments à valider"}>
        <Bell className="h-4 w-4" />{n > 0 ? <span>{n} à valider</span> : <span className="hidden sm:inline">À valider</span>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>À valider</DialogTitle><DialogDescription>Relisez chaque élément avant de le valider : il n’entre dans votre fichier qu’après votre accord.</DialogDescription></DialogHeader>
          <PendingClients companyId={id} />
          <PendingQuotes companyId={id} />
          <PendingWaivers />
          <ReportsReview companyId={id} />
        </DialogContent>
      </Dialog>
    </>
  );
}
