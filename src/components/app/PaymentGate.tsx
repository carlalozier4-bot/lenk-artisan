import { useEffect, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getCompany } from "@/lib/btp.functions";
import { checkPlatformAdmin } from "@/lib/admin.functions";
import { accessState } from "@/lib/billing";

/** Pas d'essai gratuit : tant qu'aucune offre n'est payée, l'entreprise est envoyée vers la page de vente. Les administrateurs de la plateforme sont exemptés. */
export function PaymentGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const company = useQuery({ queryKey: ["company"], queryFn: () => getCompany() });
  const admin = useQuery({ queryKey: ["platform-admin"], queryFn: () => checkPlatformAdmin(), retry: false, staleTime: 600000 });
  const c = company.data;
  const state = c ? accessState(c, new Date().toISOString().slice(0, 10)) : null;
  const unpaid = state === "trial" || state === "trial_expired" || state === "canceled";
  const blocked = !!c && unpaid && admin.isFetched && !admin.data?.admin;
  useEffect(() => { if (blocked) void navigate({ to: "/tarifs", replace: true }); }, [blocked, navigate]);
  if (c && unpaid && !admin.isFetched) return <p role="status">Chargement…</p>;
  if (blocked) return <p role="status">Redirection vers les offres…</p>;
  return <>{children}</>;
}
