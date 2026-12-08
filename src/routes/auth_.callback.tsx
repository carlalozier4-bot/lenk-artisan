import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/page-head";
export const Route=createFileRoute("/auth_/callback")({head:()=>pageHead("Confirmation du compte","Confirmation de votre accès LENK OS."),component:Callback});
/** Lien de confirmation reçu par e-mail : une fois le compte confirmé, on envoie le client directement vers la page de paiement. */
function Callback(){const navigate=useNavigate();const [message,setMessage]=useState("Confirmation en cours…");const [ok,setOk]=useState(false);
useEffect(()=>{supabase.auth.getSession().then(({data,error})=>{if(error){setMessage(error.message);return;}if(data.session){setOk(true);setMessage("Votre compte est confirmé. Direction le paiement sécurisé…");void navigate({to:"/tarifs",replace:true});}else setMessage("Ouvrez le lien de confirmation reçu par email, ou connectez-vous.");});},[navigate]);
return <div className="public-site min-h-screen flex flex-col items-center justify-center gap-6 p-6"><h1 className="text-2xl">Confirmation du compte</h1><p role="status">{message}</p>{ok?<Button asChild><Link to="/tarifs">Continuer vers le paiement</Link></Button>:<Button asChild variant="outline"><Link to="/auth">Se connecter</Link></Button>}</div>;}
