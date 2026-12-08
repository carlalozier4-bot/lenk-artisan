import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Check, ChevronDown, Clock, Headset, Layers, MessageCircle, RefreshCcw, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PublicHeader } from "@/components/public/PublicHeader";
import { PublicFooter } from "@/components/public/PublicFooter";
import { AnimatedAmount, Reveal, useMarketingMotion } from "@/components/public/Motion";
import { useSession } from "@/components/app/SessionProvider";
import { FEES_INCLUDE, OFFERS, euros, firstChargeText, ladderOf } from "@/lib/offers";
import { INSTALLMENTS, SIZE_BANDS, accessState, canSplit, commitmentCost, firstYearCost, installmentAmount, plansFor, startMonthly, type PayMode, type PlanKey, type Profile } from "@/lib/billing";
import { getCompany } from "@/lib/btp.functions";
import { startCheckout } from "@/lib/billing.functions";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/tarifs")({
  head: () => pageHead("Tarifs LENK OS : 3 offres pour le négoce automobile et VO", "Essentiel, Accompagné ou Abonnement mensuel. Licence réglable en 3 fois sans frais, paramétrage en visio, frais dégressifs récompensant votre fidélité."),
  component: Pricing,
});

const PENDING = "lenk-pending-offer";
const aideAsked = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("aide") === "1";

/** Paliers des frais de fonctionnement d'une grille, lus dans billing.ts pour que la FAQ suive toujours les vrais prix. */
const feesLadder = (profile: Profile) => {
  const p = plansFor(profile).autonome;
  const [a, b, c] = (p.ladder ?? []).map((x) => euros(x.amount));
  return `${a} par mois les 4 premiers mois, ${b} les 4 suivants, ${c} les 4 suivants, puis ${euros(p.monthly)} dès le 13e mois`;
};

const FAQ: [string, string][] = [
  ["Y a-t-il une période d'essai ?", "Non. En revanche, la démo interactive est ouverte à tous, sans inscription : elle montre le principe de fonctionnement de LENK OS avant de vous engager. Votre accès à l'outil complet s'ouvre dès le paiement validé."],
  ["Qui peut bénéficier du tarif Solo ?", "Les entrepreneurs individuels (régime réel) et les micro-entrepreneurs qui n'ont aucun salarié. Ils n'ont pas besoin des réglages de paie et d'équipes, le prix est donc plus bas. Dès que vous avez des salariés ou que vous exercez en société, le tarif Société s'applique."],
  ["Qu'est-ce qui différencie les trois offres ?", "L'Essentiel et l'Accompagné reposent sur une licence payée une fois (ou en 3 fois) plus des frais de fonctionnement mensuels dégressifs. L'Accompagné inclut en plus le paramétrage complet en visio. L'Abonnement n'a pas de licence : un tarif mensuel fixe, sans engagement."],
  ["À quoi servent les frais de fonctionnement mensuels ?", "Ils financent l'hébergement sécurisé, les sauvegardes, les mises à jour, l'entretien du raccordement à la plateforme agréée, l'aide 24 h/24 et l'assistance humaine sous 48 h. Sans eux, l'outil ne pourrait pas rester à jour ni conforme."],
  ["Comment fonctionnent les frais dégressifs ?", `Pour une société de 21 à 50 véhicules en stock : ${feesLadder("societe")}. Pour un entrepreneur individuel ou micro-entrepreneur sans salarié : ${feesLadder("solo")}. Les sociétés de 1 à 20 et de 51 véhicules en stock et plus ont leur propre grille, affichée plus haut. C'est la récompense de votre fidélité. L'engagement de 24 mois est ferme : si vous résiliez avant son terme, les mensualités restant à courir jusqu'au 24e mois restent dues.`],
  ["Que signifie l'engagement de 24 mois ?", "Les frais de fonctionnement des offres Essentiel et Accompagné sont dus pendant 24 mois à compter de l'achat : c'est un engagement ferme. Si vous résiliez avant la fin des 24 mois, les mensualités restantes jusqu'au 24e mois restent dues. Au-delà, ils se poursuivent chaque mois au tarif définitif de votre grille et vous pouvez les arrêter quand vous le souhaitez, en respectant le préavis prévu aux conditions générales."],
  ["Comment fonctionne le paiement en 3 fois ?", "La licence est divisée en 3 mensualités égales, sans frais, prélevées par carte via Stripe. Les frais de fonctionnement sont prélevés chaque mois en plus."],
  ["L'aide au paramétrage, c'est quoi exactement ?", "Une séance de travail en visio avec un expert : on reprend votre stock et votre livre de police, on règle votre régime de TVA, votre forfait carte grise, vos taux et votre pare-feu fiscal, on reprend vos réservations à venir et on enregistre les premières avec vous."],
  ["Les prix incluent-ils la TVA ?", "Les prix sont affichés TTC. LENK OS bénéficie de la franchise en base de TVA : TVA non applicable, art. 293 B du CGI."],
];

function Pricing() {
  const root = useRef<HTMLDivElement>(null);
  useMarketingMotion(root);
  const navigate = useNavigate();
  const { session } = useSession();
  const checkout = useServerFn(startCheckout);
  const [pay, setPay] = useState<PayMode>("full");
  const [setup, setSetup] = useState(false);
  const [statut, setStatut] = useState<"" | "societe" | "individuel">("");
  const [salaries, setSalaries] = useState<"non" | "oui">("non");
  const [band, setBand] = useState<Profile>("societe");
  const [drawer, setDrawer] = useState(false);
  const [busy, setBusy] = useState<PlanKey | "">("");
  const [error, setError] = useState("");
  const returned = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("paiement") : null;
  const today = new Date().toISOString().slice(0, 10);
  const company = useQuery({
    queryKey: ["company"], queryFn: () => getCompany(), enabled: !!session,
    refetchInterval: (q) => (returned === "ok" && q.state.data && accessState(q.state.data, today) !== "active" ? 2000 : false),
  });
  const active = !!company.data && accessState(company.data, today) === "active";
  // Si le statut de l'entreprise est déjà connu, on le présélectionne (une seule fois).
  useEffect(() => {
    const c = company.data;
    if (c && !statut) {
      const t = String(c.tax_regime ?? "");
      if (t.startsWith("micro") || t === "ei_reel") setStatut("individuel"); else if (t === "societe_is") setStatut("societe");
      if (c.has_employees === true) setSalaries("oui");
    }
  }, [company.data, statut]);
  const individual = statut === "individuel";
  const profile: Profile = individual && salaries === "non" ? "solo" : band;
  const PL = plansFor(profile);
  useEffect(() => { if (returned === "ok" && active && !aideAsked) void navigate({ to: "/app", search: { demo: undefined }, replace: true }); }, [returned, active, navigate]);

  async function choose(plan: PlanKey, pick?: { pay: PayMode; profile: Profile; setup: boolean }) {
    setError("");
    const sel = pick ?? { pay, profile, setup: plan === "delegation" && setup };
    if (!session) {
      // Pas encore de compte : on garde le choix, le visiteur crée son compte, puis le lien reçu par e-mail le ramène ici, vers le paiement.
      try { localStorage.setItem(PENDING, JSON.stringify({ plan, ...sel })); } catch { /* navigation privée : il rechoisira après l'inscription */ }
      void navigate({ to: "/auth", search: { mode: "signup" } });
      return;
    }
    if (company.isPending) return;
    if (active) { void navigate({ to: "/app", search: { demo: undefined } }); return; }
    setBusy(plan);
    try {
      window.location.href = (await checkout({ data: { plan, pay: sel.pay, profile: sel.profile, ...(sel.setup ? { setup: true } : {}) } })).url;
    } catch (e) { setError(e instanceof Error ? e.message : "Paiement indisponible"); setBusy(""); }
  }

  // Retour de l'e-mail de confirmation : si un choix d'offre avait été fait avant l'inscription, on ouvre directement le paiement.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!session || company.isPending || autoRan.current || returned || active) return;
    let raw: string | null = null;
    try { raw = localStorage.getItem(PENDING); } catch { /* ignore */ }
    if (!raw) return;
    autoRan.current = true;
    try { localStorage.removeItem(PENDING); } catch { /* ignore */ }
    try {
      const v = JSON.parse(raw) as { plan: PlanKey; pay: PayMode; profile: Profile; setup: boolean };
      if (v.plan in plansFor("societe")) { setPay(v.pay); void choose(v.plan, { pay: v.pay, profile: v.profile, setup: !!v.setup }); }
    } catch { /* choix illisible : on laisse la page */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, company.isPending, returned, active]);

  return (
    <div ref={root} className="public-site">
      <div className="mk-progress" aria-hidden />
      <PublicHeader />
      <section className="mk-hero !pb-10">
        <div className="mk-wrap">
          <div className="mk-kicker mk-rise">Tarifs</div>
          <h1 className="mk-rise d1" style={{ maxWidth: "17ch" }}>Un prix clair. <em>Un outil complet.</em></h1>
          <p className="mk-lead mk-rise d2 mt-7">Moins d'administratif, une marge mieux protégée, une facturation prête pour l'électronique. LENK OS réunit dans un seul outil, dédié aux hébergeurs, ce que d'autres vous vendent en plusieurs morceaux. Choisissez la formule qui vous ressemble : le paiement se fait en ligne, par carte, et votre accès s'ouvre aussitôt.</p>
          {returned === "ok" && active && aideAsked && (
            <div role="status" className="mt-6 rounded-2xl border border-primary/30 bg-primary/5 p-6">
              <p className="flex items-center gap-2 text-lg font-semibold text-primary"><Check className="h-5 w-5" />Paiement validé, bienvenue chez LENK OS</p>
              <p className="mt-2 text-sm">Notre équipe va entrer en contact avec vous très prochainement pour programmer votre rendez-vous d'installation en visio. En attendant, vous pouvez déjà ouvrir votre logiciel.</p>
              <Button asChild className="mt-4"><Link to="/app" search={{ demo: undefined }}>Accéder à mon logiciel<ArrowRight /></Link></Button>
            </div>
          )}
          {returned === "ok" && !active && <p role="status" className="mt-6 rounded-lg border bg-card p-4 text-sm">Merci, votre paiement est reçu. Votre accès s'active en quelques secondes, vous allez être redirigé automatiquement.</p>}
          {returned === "annule" && <p role="status" className="mt-6 rounded-lg border bg-card p-4 text-sm text-muted-foreground">Paiement annulé : rien n'a été débité. Vous pouvez choisir une autre formule ci-dessous.</p>}
          <div role="group" aria-label="Mode de règlement de la licence" className="mk-rise d3 mt-9 inline-flex rounded-full border bg-card p-1 text-sm">
            {(["full", "x3"] as const).map((m) => <button key={m} aria-pressed={pay === m} onClick={() => setPay(m)} className={`rounded-full px-5 py-2.5 transition-colors ${pay === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{m === "full" ? "Licence en 1 fois" : `Licence en ${INSTALLMENTS} fois sans frais`}</button>)}
          </div>
        </div>
      </section>

      <section className="pb-24">
        <div className="mk-wrap mb-6">
          <div className="rounded-2xl border bg-card">
            <button type="button" aria-expanded={drawer} onClick={() => setDrawer(!drawer)} className="flex w-full items-center justify-between gap-4 p-5 text-left">
              <span><span className="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">Votre structure</span><span className="mt-1 block text-lg font-semibold">{statut === "societe" ? "Société" : statut === "individuel" ? `Entrepreneur individuel ou micro-entrepreneur${salaries === "non" ? " · sans salarié" : " · avec salariés"}` : "Société, entrepreneur individuel ou micro : choisissez pour voir votre tarif"}</span></span>
              <span className="flex items-center gap-3"><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{profile === "solo" ? "Tarif Solo" : `Tarif Société · ${SIZE_BANDS.find((b) => b.profile === profile)?.label ?? ""}`}</span><ChevronDown className={`h-5 w-5 transition-transform ${drawer ? "rotate-180" : ""}`} /></span>
            </button>
            {drawer && (
              <div className="border-t p-5">
                <div role="radiogroup" aria-label="Votre structure" className="flex flex-wrap gap-2">
                  {([["societe", "Société"], ["individuel", "Entrepreneur individuel ou micro-entrepreneur"]] as const).map(([v, l]) => <button key={v} role="radio" aria-checked={statut === v} aria-selected={statut === v} onClick={() => setStatut(v)} className="mk-tab">{l}</button>)}
                </div>
                {individual && (
                  <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
                    <span>Avez-vous des salariés ?</span>
                    {(["non", "oui"] as const).map((v) => <button key={v} role="radio" aria-checked={salaries === v} onClick={() => setSalaries(v)} className="mk-tab" aria-selected={salaries === v}>{v === "non" ? "Non, je travaille seul" : "Oui"}</button>)}
                  </div>
                )}
                {profile !== "solo" && (
                  <div role="radiogroup" aria-label="Nombre de véhicules en stock" className="mt-5 flex flex-wrap items-center gap-3 text-sm">
                    <span>Combien de véhicules en stock en moyenne ?</span>
                    {SIZE_BANDS.map((b) => <button key={b.profile} role="radio" aria-checked={band === b.profile} aria-selected={band === b.profile} onClick={() => setBand(b.profile)} className="mk-tab">{b.label}</button>)}
                  </div>
                )}
                <p className="mt-5 text-sm text-muted-foreground">{profile === "solo" ? "Le tarif Solo est réservé aux entrepreneurs individuels et micro-entrepreneurs sans salarié : ils n'ont pas besoin des réglages de paie et d'équipes, le prix est donc plus doux." : "Le tarif Société s'applique aux sociétés et aux entrepreneurs avec salariés : paie, équipes et pointage sont inclus."}</p>
              </div>
            )}
          </div>
        </div>
        <div className="mk-wrap grid gap-5 lg:grid-cols-3">
          {OFFERS.map((o, i) => {
            const p = PL[o.key];
            const split = pay === "x3" && canSplit(p);
            return (
              <Reveal key={o.key} delay={i * 100}>
                <div className={`mk-price h-full ${o.highlight ? "hl" : ""}`}>
                  {o.highlight && <span className="absolute -top-3 left-8 rounded-full bg-warning px-3 py-1 text-[11px] font-bold text-white">LE PLUS CHOISI</span>}
                  <span className="muted text-xs">{o.tag}</span>
                  <h2 className="mt-2 text-2xl font-semibold">{o.name}</h2>
                  <p className="muted mt-3 text-sm leading-relaxed">{o.pitch}</p>
                  <div className="mt-6">
                    {p.upfront ? (
                      <>
                        <p className="text-4xl font-semibold tabular" style={{ fontFamily: "var(--font-display)" }}>{split ? <>{INSTALLMENTS} × <AnimatedAmount cents={installmentAmount(p)} /></> : <AnimatedAmount cents={p.upfront} />}</p>
                        <p className="muted mt-1 text-sm">licence{split ? ` (soit ${euros(p.upfront)})` : ""}</p>
                        <p className="muted mt-3 text-sm">puis des frais de fonctionnement dégressifs : <strong><AnimatedAmount cents={startMonthly(p)} suffix="/mois" /></strong>, jusqu'à <strong><AnimatedAmount cents={p.monthly} suffix="/mois" /></strong> dès le 13e mois</p>
                        <p className="muted mt-1 text-xs">Engagement de {p.commitmentMonths} mois sur les frais. Coût total sur {p.commitmentMonths} mois : <AnimatedAmount cents={commitmentCost(p)} />.</p>
                        {o.key === "autonome" && <p className="mt-3 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: "color-mix(in oklab,currentColor 25%,transparent)" }}>Total sur 12 mois : <strong><AnimatedAmount cents={firstYearCost(p)} /></strong></p>}
                      </>
                    ) : (
                      <>
                        <p className="text-4xl font-semibold tabular" style={{ fontFamily: "var(--font-display)" }}><AnimatedAmount cents={p.monthly} /><span className="text-base font-normal"> /mois</span></p>
                        <p className="muted mt-1 text-sm">tarif fixe, sans engagement, résiliable à tout moment</p>
                        <p className="mt-3 rounded-lg border px-3 py-2 text-sm">Total sur 12 mois : <strong><AnimatedAmount cents={firstYearCost(p, setup)} /></strong>{setup ? " (aide au paramétrage incluse)" : ""}</p>
                        {p.setupAddon && <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm"><input type="checkbox" className="mt-1" checked={setup} onChange={(e) => setSetup(e.target.checked)} /><span>Ajouter l'<strong>aide au paramétrage en visio</strong> : <AnimatedAmount cents={p.setupAddon} />, <em>une seule fois</em></span></label>}
                      </>
                    )}
                  </div>
                  {(() => { const f = firstChargeText(p, pay, setup && !!p.setupAddon); return (
                    <div className="muted mt-4 border-t pt-4 text-xs" style={{ borderColor: "color-mix(in oklab,currentColor 18%,transparent)" }}>
                      <p>Premier règlement : <strong className="text-sm"><AnimatedAmount cents={f.total} /></strong> ({f.detail})</p>
                      {f.then && <p className="mt-1">{f.then}</p>}
                    </div>); })()}
                  <ul className="mt-5 flex-1 space-y-2.5 text-sm">{o.features.map((f) => <li key={f} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0" />{f}</li>)}</ul>
                  <Button className="mt-8" variant={o.highlight ? "secondary" : "default"} size="lg" disabled={busy !== ""} onClick={() => void choose(o.key)}>{busy === o.key ? "Redirection vers le paiement…" : active ? "Ouvrir mon espace" : o.cta}<ArrowRight /></Button>
                </div>
              </Reveal>
            );
          })}
        </div>
        {error && <p role="alert" className="mk-wrap mt-4 text-sm text-destructive">{error}</p>}
        <p className="mk-wrap mt-6 text-xs text-muted-foreground">Prix TTC. TVA non applicable, art. 293 B du CGI. Paiement sécurisé par carte via Stripe. {session ? "" : "Vous serez invité à créer votre compte avant le paiement."}</p>
      </section>

      <section className="mk-section mk-dark">
        <div className="mk-wrap grid items-center gap-14 lg:grid-cols-2">
          <Reveal>
            <div className="mk-kicker">Fidélité récompensée</div>
            <h2 className="mk-h2 wide">Plus vous restez, moins vous payez.</h2>
            <p className="mk-lead mt-6">Les frais de fonctionnement des offres Essentiel et Accompagné baissent par paliers : vous commencez à {euros(startMonthly(PL.autonome))}, vous finissez à {euros(PL.autonome.monthly)} par mois. Le tarif ne remonte jamais tant que vous restez avec nous.</p>
            <p className="mk-lead mt-4 !text-sm">Engagement ferme de 24 mois : en cas de résiliation anticipée, les mensualités restantes jusqu'au 24e mois restent dues. Ensuite, reconduction mensuelle résiliable à tout moment.</p>
          </Reveal>
          <div className="space-y-4">
            {ladderOf(PL.autonome).map((s, i) => (
              <Reveal key={s.when} delay={i * 90}>
                <div>
                  <div className="mb-1.5 flex justify-between text-sm"><span>{s.when}</span><strong className="tabular">{euros(s.amount)}/mois</strong></div>
                  <div className="mk-bar" style={{ background: "color-mix(in oklab,var(--primary-foreground) 20%,transparent)" }}><i style={{ "--w": `${Math.round((s.amount / (PL.autonome.ladder?.[0]?.amount ?? 1)) * 100)}%`, background: "var(--primary-foreground)" } as React.CSSProperties} /></div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mk-section">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Frais de fonctionnement</div><h2 className="mk-h2 wide">Ce que vous payez chaque mois, et pourquoi.</h2><p className="mk-lead mt-6">Un logiciel de gestion d'établissement doit rester à jour, sûr et conforme chaque jour : la réglementation évolue, la facturation électronique se déploie, vos besoins aussi. Voici tout ce que les frais mensuels couvrent.</p></Reveal>
          <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEES_INCLUDE.map((f, i) => <Reveal key={f.title} delay={(i % 3) * 80}><div className="mk-card h-full"><Sparkles className="mb-4 h-5 w-5 text-primary" /><h3 className="text-lg font-semibold">{f.title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.text}</p></div></Reveal>)}
          </div>
        </div>
      </section>

      <section className="mk-section bg-card">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Pourquoi LENK OS</div><h2 className="mk-h2 wide">Plus qu'un logiciel de stock.</h2><p className="mk-lead mt-6">Les outils généralistes vous donnent un tableau de bord. LENK OS vous donne un associé qui connaît le négoce automobile.</p></Reveal>
          <div className="mt-12 overflow-hidden rounded-2xl border">
            {[["Dédié au négoce automobile", "Livre de police, stock VO, coût de revient, TVA sur marge, démarches SIV et garanties, réglés sur vos activités"], ["Pare-feu fiscal et reste à vivre", "Vous savez ce que vous pouvez vraiment vous verser, après URSSAF, TVA et impôts"], ["Facturation électronique native", "Raccordement en direct à une plateforme agréée, maintenu pour vous"], ["IA utile au quotidien", "Lecture des factures fournisseurs, conseiller fiscal, messages voyageurs pré-remplis"], ["Équipe d'accueil et de ménage connectée", "Rotations de ménage, check-in et check-out, espace salarié"], ["Un humain quand il le faut", "Ligne WhatsApp directe, réponse sous 48 h, aide disponible 24 h/24"]].map(([t, d], i) => <Reveal key={t} delay={i * 50}><div className="grid gap-1 border-t p-5 first:border-t-0 md:grid-cols-[1fr_1.6fr] md:gap-6"><div className="flex items-center gap-2 font-medium"><Check className="h-4 w-4 text-primary" />{t}</div><p className="text-sm text-muted-foreground">{d}</p></div></Reveal>)}
          </div>
        </div>
      </section>

      <section className="mk-section">
        <div className="mk-wrap grid gap-10 md:grid-cols-3">
          {[[ShieldCheck, "Sans mauvaise surprise", "Prix TTC affichés, TVA non applicable. Le montant de votre premier règlement est indiqué avant de payer."], [Headset, "Un humain qui répond", "Ligne WhatsApp directe, réponse en moins de 48 h, en plus de l'aide disponible 24 h/24."], [Layers, "Un outil qui progresse", "Les nouvelles fonctions et les adaptations réglementaires sont incluses, sans repasser à la caisse."], [Clock, "Prêt tout de suite", "Paiement validé, accès ouvert : vous démarrez dans la minute, ou avec un expert en visio selon votre offre."], [RefreshCcw, "Fidélité récompensée", "Des frais mensuels qui baissent par paliers au fil des mois, tant que vous restez avec nous."], [MessageCircle, "Vos données restent les vôtres", "Chaque entreprise ne voit que ses propres données, avec des accès contrôlés par utilisateur."]].map(([I, t, d], i) => { const Icon = I as typeof Sparkles; return <Reveal key={String(t)} delay={(i % 3) * 90}><Icon className="h-7 w-7 text-primary" /><h3 className="mt-4 text-lg font-semibold">{String(t)}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{String(d)}</p></Reveal>; })}
        </div>
      </section>

      <section className="mk-section bg-card">
        <div className="mk-wrap grid gap-14 lg:grid-cols-[.8fr_1.2fr]">
          <Reveal><div className="mk-kicker">Questions fréquentes</div><h2 className="mk-h2">Tout savoir avant de choisir.</h2></Reveal>
          <Accordion type="single" collapsible>{FAQ.map(([q, a], i) => <AccordionItem value={String(i)} key={q}><AccordionTrigger className="text-left">{q}</AccordionTrigger><AccordionContent className="text-muted-foreground">{a}</AccordionContent></AccordionItem>)}</Accordion>
        </div>
      </section>

      <section className="mk-section text-center">
        <div className="mk-wrap"><Reveal><h2 className="mk-h2 wide mx-auto">Pas encore décidé ? Voyez comment ça marche.</h2><p className="mk-lead mx-auto mt-5">La démo interactive montre le principe de LENK OS, sans inscription.</p><div className="mt-8 flex justify-center gap-3"><Button asChild size="lg"><Link to="/app" search={{ demo: true }}>Ouvrir la démo<ArrowRight /></Link></Button></div></Reveal></div>
      </section>
      <PublicFooter />
    </div>
  );
}
