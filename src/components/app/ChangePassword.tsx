import { useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const MIN_PASSWORD = 10;

/** Règles du nouveau mot de passe (pures, testables). */
export function passwordError(current: string, next: string, again: string): string | null {
  if (next.length < MIN_PASSWORD) return `Le nouveau mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`;
  if (next !== again) return "Les deux nouveaux mots de passe ne sont pas identiques.";
  if (next === current) return "Le nouveau mot de passe doit être différent de l’actuel.";
  return null;
}

/** Changement de mot de passe pour un compte connecté (salarié, sous-traitant, client) : l'ancien mot de passe est redemandé. */
export function ChangePassword() {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [ok, setOk] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    const current = String(f.get("current") ?? ""), next = String(f.get("next") ?? ""), again = String(f.get("again") ?? "");
    setOk(false);
    const bad = passwordError(current, next, again);
    if (bad) { setMessage(bad); return; }
    setBusy(true); setMessage("");
    try {
      const { data } = await supabase.auth.getUser();
      const email = data.user?.email;
      if (!email) throw new Error("Session expirée : reconnectez-vous.");
      const check = await supabase.auth.signInWithPassword({ email, password: current });
      if (check.error) throw new Error("Le mot de passe actuel est incorrect.");
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) throw new Error(/same|different/i.test(error.message) ? "Le nouveau mot de passe doit être différent de l’actuel." : error.message);
      form.reset(); setOk(true); setMessage("Mot de passe modifié. Utilisez-le dès votre prochaine connexion.");
    } catch (err) { setMessage(err instanceof Error ? err.message : "Modification impossible."); }
    finally { setBusy(false); }
  }
  return (
    <div className="mt-2 text-sm">
      <button type="button" className="inline-flex items-center gap-1.5 underline" aria-expanded={open} onClick={() => setOpen(!open)}><KeyRound className="h-4 w-4" />Changer mon mot de passe</button>
      {open && (
        <form onSubmit={submit} className="mt-3 max-w-sm space-y-3 rounded-lg border bg-card p-4">
          <div><Label htmlFor="pw-current">Mot de passe actuel</Label><Input id="pw-current" name="current" type="password" autoComplete="current-password" required /></div>
          <div><Label htmlFor="pw-next">Nouveau mot de passe ({MIN_PASSWORD} caractères minimum)</Label><Input id="pw-next" name="next" type="password" minLength={MIN_PASSWORD} autoComplete="new-password" required /></div>
          <div><Label htmlFor="pw-again">Confirmez le nouveau mot de passe</Label><Input id="pw-again" name="again" type="password" minLength={MIN_PASSWORD} autoComplete="new-password" required /></div>
          <Button disabled={busy}>Enregistrer</Button>
          {message && <p role={ok ? "status" : "alert"} className={ok ? "text-sm" : "text-sm text-destructive"}>{message}</p>}
        </form>
      )}
    </div>
  );
}
