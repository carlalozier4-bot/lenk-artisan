import { Link } from "@tanstack/react-router";
import { Checkbox } from "@/components/ui/checkbox";

/** Case « J'accepte les CGU » : le lien s'ouvre dans un nouvel onglet pour ne pas perdre le formulaire. */
export function TermsCheckbox({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-border p-3 text-left">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" aria-required="true" />
      <label htmlFor={id} className="cursor-pointer text-sm leading-snug">
        J’ai lu et j’accepte les{" "}
        <Link to="/cgu" target="_blank" rel="noopener noreferrer" className="font-medium underline" onClick={(e) => e.stopPropagation()}>conditions générales d’utilisation</Link>
        , y compris la protection des données personnelles.
      </label>
    </div>
  );
}
