import { Link } from "@tanstack/react-router";
import { HardHat } from "lucide-react";
import { SUPPORT_EMAIL } from "@/lib/support";
export function PublicFooter() {
  return (
    <footer className="public-footer">
      <Link to="/" className="flex items-center gap-2 font-semibold"><HardHat className="text-primary" />LENK OS</Link>
      <span className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground"><Link to="/tarifs">Tarifs</Link><Link to="/cgu">Conditions générales</Link><Link to="/app" search={{ demo: true }}>Démo</Link><a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Aide & support LENK OS")}`}>Aide &amp; support</a></span>
      <span>© {new Date().getFullYear()} LENK OS</span>
    </footer>
  );
}
