import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  ShoppingBag,
  Inbox,
  MessageSquareQuote,
  Users,
  Package,
  ScrollText,
  Flame,
  FlaskConical,
  Calculator,
  Tag,
  Boxes,
  ArrowLeftRight,
  ScanLine,
  Receipt,
  CalendarClock,
  BookOpen,
  Percent,
  Landmark,
  Megaphone,
  TrendingUp,
  Target,
  ListTodo,
  Flag,
  UserCog,
  Settings,
  Sparkles,
  Undo2,
  Contact,
  BookCheck,
  ShieldCheck,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ART_ACTIVITY_TABS as ACTIVITY_TABS, artProfile as autoProfile } from "@/lib/artisan";
import { getCompany } from "@/lib/btp.functions";
import { isSociete } from "@/lib/accounting";
import { checkPlatformAdmin } from "@/lib/admin.functions";
import { useSession } from "./SessionProvider";

export const NAV = [
  {
    pole: "Pilotage",
    items: [
      { title: "Mon mois", url: "/app", icon: LayoutDashboard },
      { title: "À faire", url: "/a-faire", icon: ListTodo },
      { title: "Points d'étape", url: "/points-etape", icon: Flag },
    ],
  },
  {
    pole: "Ventes",
    items: [
      { title: "Commandes", url: "/commandes", icon: ShoppingBag },
      { title: "Précommandes & liste d'attente", url: "/reservations-site", icon: Inbox },
      { title: "Demandes de devis", url: "/demandes-devis", icon: MessageSquareQuote },
      { title: "Devis & factures", url: "/devis-factures", icon: Receipt },
      { title: "Rétractations", url: "/retractations", icon: Undo2 },
      { title: "Clientes", url: "/clientes", icon: Users },
    ],
  },
  {
    pole: "Catalogue & fabrication",
    items: [
      { title: "Catalogue", url: "/catalogue", icon: Package },
      { title: "Mes bougies & fondants", url: "/mes-creations", icon: Sparkles },
      { title: "Recettes & prix de revient", url: "/recettes", icon: ScrollText },
      { title: "Fabrication", url: "/fabrication", icon: Flame },
      { title: "Calculateur bougies & fondants", url: "/calculateur", icon: Calculator },
      { title: "Tests de combustion", url: "/tests-qualite", icon: FlaskConical },
      { title: "Étiquettes CLP", url: "/etiquettes-clp", icon: Tag },
      { title: "Fiches de sécurité", url: "/fiches-securite", icon: ShieldCheck },
    ],
  },
  {
    pole: "Stock",
    items: [
      { title: "Matières", url: "/matieres", icon: Boxes },
      { title: "Mouvements de stock", url: "/mouvements-stock", icon: ArrowLeftRight },
    ],
  },
  {
    pole: "Argent",
    items: [
      { title: "Dépenses", url: "/depenses", icon: ScanLine },
      { title: "Charges fixes", url: "/charges-fixes", icon: CalendarClock },
      { title: "Livre des recettes", url: "/livre-recettes", icon: BookOpen },
      { title: "URSSAF", url: "/urssaf", icon: Percent, horsSociete: true },
      { title: "Trésorerie & 90 j", url: "/tresorerie", icon: Landmark },
      { title: "Comptabilité (FEC)", url: "/comptabilite", icon: BookCheck, societe: true },
    ],
  },
  {
    pole: "Communication",
    items: [
      { title: "Réseaux sociaux", url: "/reseaux-sociaux", icon: Megaphone },
      { title: "Abonnés", url: "/abonnes", icon: TrendingUp },
      { title: "Publicités", url: "/publicites", icon: Target },
    ],
  },
  {
    pole: "Équipe & Réglages",
    items: [
      { title: "Salariés (dossiers RH)", url: "/salaries", icon: Contact, salaries: true },
      { title: "Équipe & accès", url: "/equipe", icon: UserCog, salaries: true },
      { title: "Paramètres de l'atelier", url: "/parametres", icon: Settings },
    ],
  },
] as const;

export function AppSidebar() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { session } = useSession();
  const demo = useRouterState({ select: (r) => r.location.search.demo === true });
  const checkAdmin = useServerFn(checkPlatformAdmin);
  const admin = useQuery({
    queryKey: ["platform-admin"],
    queryFn: () => checkAdmin(),
    enabled: Boolean(session) && !demo,
    retry: false,
    staleTime: 600000,
  });
  const readCompany = useServerFn(getCompany);
  const company = useQuery({
    queryKey: ["company"],
    queryFn: () => readCompany(),
    enabled: Boolean(session) && !demo,
    staleTime: 60000,
  });
  const societe = isSociete(company.data),
    isIS = company.data?.tax_regime === "societe_is",
    assujetti = company.data?.tva_regime === "reel";
  // Personnalisation métier : négoce VO, dépôt-vente, import… (menu adapté aux activités cochées).
  const profile = autoProfile(demo || !session ? ["tous"] : (company.data?.trade_keys ?? null));
  // Tant que l'entreprise charge, on n'affiche que les onglets communs (pas de menu complet qui « clignote »).
  const loadingCompany = Boolean(session) && !demo && !company.data;
  const hidden = new Set(loadingCompany ? ACTIVITY_TABS : profile.hidden);
  const ordered = (items: readonly (typeof NAV)[number]["items"][number][]) => [...items];
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-2 px-1 py-1.5">
          {company.data?.logo_data ? (
            <img
              src={String(company.data.logo_data)}
              alt={`Logo ${company.data.name ?? ""}`}
              width="32"
              height="32"
              className="h-8 w-8 shrink-0 rounded-md bg-white object-contain"
            />
          ) : company.data?.name ? (
            <div
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground"
            >
              {String(company.data.name).trim().charAt(0).toUpperCase()}
            </div>
          ) : (
            <img
              src="/lenk-mark.png"
              alt="LENK"
              width="32"
              height="32"
              className="h-8 w-8 shrink-0 rounded-md"
            />
          )}
          <div className="min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
            <div className="truncate text-sm font-semibold text-sidebar-accent-foreground">
              {company.data?.name || "LENK OS"}
            </div>
            <div className="truncate text-[11px] text-sidebar-foreground/70">
              {company.data?.name ? "Atelier · propulsé par LENK OS" : profile.label}
            </div>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {NAV.map((g) => {
          const items = ordered(g.items).filter(
            (it) =>
              !hidden.has(it.url) &&
              (!loadingCompany ||
                !("societe" in it || "tva" in it || "horsSociete" in it || "salaries" in it)) &&
              (!("societe" in it && it.societe) || societe) &&
              (!("tva" in it && it.tva) || assujetti) &&
              (!("horsSociete" in it && it.horsSociete) || !isIS) &&
              (!("salaries" in it && it.salaries) || company.data?.has_employees !== false),
          );
          // Un pôle dont tous les onglets sont masqués par les activités ou le statut n'apparaît pas.
          if (!items.length) return null;
          return (
            <SidebarGroup key={g.pole} className="py-1">
              <SidebarGroupLabel className="text-[10px] uppercase tracking-[0.12em] text-sidebar-foreground/50">
                {g.pole}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((it) => (
                    <SidebarMenuItem key={it.url}>
                      <SidebarMenuButton
                        asChild
                        size="sm"
                        isActive={path === it.url}
                        tooltip={profile.rename[it.url] ?? it.title}
                      >
                        <Link to={it.url} search={demo || !session ? { demo: true } : {}}>
                          <it.icon />
                          <span>{profile.rename[it.url] ?? it.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border text-[11px] text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
        {admin.data?.admin && (
          <Link to="/admin" className="font-medium text-sidebar-foreground underline">
            Administration
          </Link>
        )}
        {demo || !session ? "Démonstration · LENK OS" : "Espace établissement"}
      </SidebarFooter>
    </Sidebar>
  );
}
