import { createFileRoute } from "@tanstack/react-router";
import { ArtisanDemoDashboard } from "@/components/app/ArtisanViews";
import { pageHead } from "@/lib/page-head";
export const Route=createFileRoute("/app")({validateSearch:(s:Record<string,unknown>)=>({demo:s["demo"]===true||s["demo"]==="true"?true:undefined}),head:()=>pageHead("Mon mois","Objectif du mois, ventes, fabrication, stock de matières, marges et URSSAF de votre atelier."),component:ArtisanDemoDashboard});
