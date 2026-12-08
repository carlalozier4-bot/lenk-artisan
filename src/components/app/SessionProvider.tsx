import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { clearRecoveryPending, recoveryPending, setRecoveryPending } from "@/lib/recovery-flag";
const SessionContext=createContext<{session:Session|null;ready:boolean}>({session:null,ready:false});
export function SessionProvider({children}:{children:ReactNode}) {
  const [state,setState]=useState<{session:Session|null;ready:boolean}>({session:null,ready:false}); const queryClient=useQueryClient(); const router=useRouter();
  useEffect(()=>{
    let active=true;
    let identity:string|null=null;
    let receivedEvent=false;
    function accept(session:Session|null,event?:string){
      if(!active)return;
      const next=session?.user.id??null;
      const changed=identity!==next;
      if(changed){
        // Cancel and evict synchronously before publishing a new identity.
        // Do not wait and clear later: a newer account may already be loading.
        void queryClient.cancelQueries();
        queryClient.clear();
      }
      identity=next;
      setState({session,ready:true});
      // Lien « mot de passe oublié » : quelle que soit la page d'arrivée, on propose de choisir un nouveau mot de passe.
      if(event==="PASSWORD_RECOVERY")setRecoveryPending();
      if(!session)clearRecoveryPending();
      // Tant que le nouveau mot de passe n'est pas enregistré, la session ouverte par le lien ne donne accès qu'à cette page.
      if(session&&recoveryPending()&&window.location.pathname!=="/auth/reset")void router.navigate({to:"/auth/reset",replace:true});
      if(changed||event==="USER_UPDATED"){
        if(!changed&&next)void queryClient.invalidateQueries();
        void router.invalidate();
      }
    }
    supabase.auth.getSession().then(({data})=>{if(!receivedEvent)accept(data.session);}).catch(()=>{if(!receivedEvent)accept(null);});
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{receivedEvent=true;accept(session,event);});
    return ()=>{active=false;data.subscription.unsubscribe();};
  },[queryClient,router]);
  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}
export const useSession=()=>useContext(SessionContext);