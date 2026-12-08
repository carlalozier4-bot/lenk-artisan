import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { CompanyForm } from "@/components/app/CompanyForm";
import { useSession } from "@/components/app/SessionProvider";
import { getCompany } from "@/lib/btp.functions";
import { getMyWorkspace } from "@/lib/team.functions";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { accessState } from "@/lib/billing";
import { checkPlatformAdmin } from "@/lib/admin.functions";
import { statusConfirmed } from "@/lib/company-status";
import { pageHead } from "@/lib/page-head";
import { OpeningScreen } from "@/components/app/OpeningScreen";
const options=queryOptions({queryKey:["company"],queryFn:()=>getCompany()});
export const Route=createFileRoute("/_authenticated/onboarding")({head:()=>pageHead("Bienvenue dans votre établissement","Configurez l’identité, la fiscalité et la taxe de séjour de votre établissement."),loader:({context})=>context.queryClient.ensureQueryData(options),component:Onboarding});
function Onboarding(){const {data:company}=useSuspenseQuery(options);const {session}=useSession();const navigate=useNavigate();const member=useQuery({queryKey:["my-workspace"],queryFn:()=>getMyWorkspace(),enabled:!company,retry:false});useEffect(()=>{if(!company&&member.data)void navigate({to:"/mon-espace"});},[company,member.data,navigate]);const done=statusConfirmed(company);const paid=company?accessState(company,new Date().toISOString().slice(0,10))==="active":false;const admin=useQuery({queryKey:["platform-admin"],queryFn:()=>checkPlatformAdmin(),retry:false,staleTime:600000});const isAdmin=Boolean(admin.data?.admin);
// Pas d'essai : sans offre payée, le chemin passe par la page de vente (sauf administrateurs et membres d'une équipe).
const toPayment=admin.isFetched&&!isAdmin&&!paid&&(company?true:member.isFetched&&!member.data);
useEffect(()=>{if(toPayment)void navigate({to:"/tarifs",replace:true});},[toPayment,navigate]);
useEffect(()=>{if(done&&!toPayment&&(paid||isAdmin))void navigate({to:"/app",search:{demo:undefined},replace:true});},[done,toPayment,paid,isAdmin,navigate]);if(toPayment)return <OpeningScreen/>;
if(done)return <OpeningScreen/>;if(!company&&member.isPending)return <OpeningScreen/>;return <div className="public-site min-h-screen"><main className="mx-auto max-w-3xl px-5 py-14"><span className="section-kicker">VOTRE ENTREPRISE, EN TROIS ÉTAPES</span><h1 className="mb-8 mt-3 text-3xl font-semibold">{company?company.name:"Prenez les commandes."}</h1><CompanyForm company={company} initial={{email:session?.user.email??"",name:String(session?.user.user_metadata["company_name"]??""),siret:String(session?.user.user_metadata["siret"]??""),tax_regime:String(session?.user.user_metadata["tax_regime"]??"micro_classique")}} onSaved={()=>navigate({to:"/app",search:{demo:undefined}})}/></main></div>;}