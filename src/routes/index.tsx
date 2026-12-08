import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, BadgeCheck, Bell, Bot, BookLock, CarFront, Check, ClipboardList, FileCheck2, Gauge, HandCoins, Landmark, ShieldAlert, ShieldCheck, Smartphone, TrendingUp, Users, Wallet, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PublicHeader } from "@/components/public/PublicHeader";
import { PublicFooter } from "@/components/public/PublicFooter";
import { CountUp, Reveal, useMarketingMotion } from "@/components/public/Motion";
import { OFFERS, TRADE_STORIES, priceFrom } from "@/lib/offers";
import { TRADES } from "@/lib/trades";
import { pageHead } from "@/lib/page-head";




export const Route = createFileRoute("/")({
  head: () => pageHead("Le logiciel de gestion du négoce automobile et des véhicules d'occasion", "LENK OS : livre de police numérique, stock VO, coût de revient et marges, frais d'atelier, démarches SIV sous 15 jours, TVA sur marge, garanties et trésorerie. Pensé pour le négoce VO, pas un ERP générique."),
  component: Landing,
});

/* Photos libres de droits (licence Unsplash), servies par le CDN Unsplash. */
const PHOTO = (id: string, w = 1400) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=75`;
/** Photo avec repli : si l'image ne se charge pas, un fond acier → bordeaux la remplace, jamais d'icône cassée. */
function Photo({ id, w, alt, className, eager, srcSet, sizes }: { id: string; w: number; alt: string; className: string; eager?: boolean; srcSet?: string; sizes?: string }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  // L'image peut échouer avant que React ne soit prêt (rendu serveur) : on vérifie aussi au montage et après un délai.
  useEffect(() => {
    const img = ref.current;
    const check = () => { if (img && img.complete && img.naturalWidth === 0) setFailed(true); };
    check();
    const t = window.setTimeout(() => { if (img && (!img.complete || img.naturalWidth === 0)) setFailed(true); }, 8000);
    return () => window.clearTimeout(t);
  }, []);
  if (failed) return <div role="img" aria-label={alt} className={`${className} bg-gradient-to-br from-[#E9EBEE] via-[#5B6470] to-[#7A1F2B]`} />;
  return <img src={PHOTO(id, w)} srcSet={srcSet} sizes={sizes} alt={alt} width={w} height={Math.round(w * 0.75)} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} ref={ref} onError={() => setFailed(true)} className={className} />;
}
const HERO_PHOTO = { id: "photo-1652454420939-c4a80fe071c5", alt: "Berline noire garée devant un bâtiment moderne", credit: "Ivan Kazlouskij" };
const GALLERY = [
  { id: "photo-1685091955352-4bb8796aef12", alt: "Rangée de voitures d'occasion sur un parc", title: "Négoce VO", text: "Livre de police, stock, coût de revient et marge nette par véhicule.", credit: "Koons Automotive" },
  { id: "photo-1701518367658-fe45bf7dfe32", alt: "Vitrine d'un négoce automobile avec affiche de vente", title: "Dépôt-vente & showroom", text: "Prix affiché, bons de commande, acomptes et garanties suivis.", credit: "Chelaxy Designs" },
  { id: "photo-1652454420939-c4a80fe071c5", alt: "Voiture noire préparée pour la vente", title: "Préparation & atelier", text: "Contrôle technique, révision, valeting : chaque frais dans le coût de revient.", credit: "Ivan Kazlouskij" },
];

const BEFORE_AFTER: [string, string][] = [
  ["Votre livre de police est un cahier, ou un tableur que personne n'ose modifier.", "Un livre de police numérique, numéroté seul, qui refuse un vendeur non identifié et se conserve 10 ans."],
  ["Vous ne savez pas ce qu'une voiture vous a vraiment coûté avant de la vendre.", "Chaque frais d'atelier s'ajoute au coût de revient : vous voyez la marge nette avant même de fixer le prix."],
  ["La déclaration d'achat SIV se fait « quand on y pense », parfois après 15 jours.", "La démarche est créée à l'entrée du véhicule et passe en rouge avant l'échéance."],
  ["La TVA sur marge se recalcule à la main, véhicule par véhicule.", "Marge brute, TVA sur marge et marge nette calculées à chaque vente, mention légale sur la facture."],
  ["Des véhicules dorment sur le parc sans que personne ne s'en rende compte.", "Alerte au-delà de 60 jours, valeur du stock immobilisé et délai moyen de vente en direct."],
  ["Le solde du compte semble confortable, puis arrivent URSSAF, TVA et impôts.", "Le pare-feu fiscal met de côté ce qui n'est pas à vous. Vous voyez ce que vous pouvez vraiment vous verser."],
];

const BENTO: { icon: typeof Wallet; title: string; text: string; cls?: string }[] = [
  { icon: CarFront, title: "Livre de police & stock VO", text: "Immatriculation, VIN, vendeur et justificatif, prix d'achat, statut du parc : le registre des objets mobiliers tenu au jour le jour.", cls: "w4" },
  { icon: Wrench, title: "Frais & atelier", text: "CT, révision, pneus, carrosserie, valeting : le coût de revient de chaque véhicule." },
  { icon: HandCoins, title: "Ventes & acomptes", text: "Bon de commande, acompte, vente : le livre de police se met à jour seul." },
  { icon: FileCheck2, title: "Démarches SIV", text: "Déclaration d'achat sous 15 jours, changement de titulaire, non-gage, cession." },
  { icon: Gauge, title: "Marges & rotation", text: "Marge nette, taux de marge, délai moyen de vente, valeur du stock immobilisé." },
  { icon: ShieldCheck, title: "Pare-feu fiscal", text: "URSSAF, TVA sur marge, impôts et matelas de sécurité mis de côté avant que vous ne dépensiez.", cls: "w3" },
  { icon: ShieldAlert, title: "Contrôle & conformité", text: "Vendeur non identifié, DA en retard, CT de plus de 6 mois, espèces au-delà du plafond : tout est signalé.", cls: "w3" },
  { icon: ClipboardList, title: "Registre des achats", text: "Achats, reprises, enchères et imports : canal, règlement et justificatifs.", cls: "w3" },
  { icon: Users, title: "Acquéreurs & fournisseurs", text: "Fichier des tiers avec pièce d'identité ou SIRET, véhicules associés.", cls: "w3" },
  { icon: BadgeCheck, title: "Garanties VO", text: "Garantie légale et extensions commerciales, fin calculée, sinistres suivis." },
  { icon: Wallet, title: "Factures, compta & paie", text: "Factures avec mention TVA sur marge, livre de recettes, comptabilité et paie de votre équipe.", cls: "w4" },
];

const FAQ: [string, string][] = [
  ["LENK OS est-il un ERP généraliste ?", "Non. Cette version est construite pour le négoce automobile : achat-revente de véhicules d'occasion, dépôt-vente, reprises et import. Vous ne voyez que ce qui compte pour votre parc."],
  ["Le livre de police numérique est-il conforme ?", "LENK OS reprend les mentions du registre des objets mobiliers (art. 321-7 du Code pénal) : numéro d'ordre, date, description du véhicule, prix et identité du vendeur avec son justificatif. Les entrées sont numérotées dans l'ordre et conservées. Vérifiez auprès de votre préfecture les modalités qui s'appliquent à votre activité."],
  ["Comment est calculée la TVA sur marge ?", "Sur la marge brute (prix de vente moins prix d'achat) : marge ÷ 1,2 × 20 %. Si votre entreprise est en franchise de TVA, vous décochez le régime dans vos réglages ; à confirmer avec votre comptable."],
  ["Suis-je prêt pour la facturation électronique ?", "Oui. LENK OS est raccordé en direct à une plateforme agréée : vos factures y sont transmises depuis le logiciel et leur statut est suivi."],
  ["Dois-je être à l'aise avec l'informatique ?", "Pas du tout. L'offre Accompagné inclut un paramétrage complet en visio : reprise de votre stock, de vos tiers et de vos réglages. Avec l'Essentiel, un guide pas à pas et un assistant intégré vous accompagnent."],
  ["Mes données sont-elles protégées ?", "Chaque entreprise ne voit que ses propres données, avec des accès contrôlés par utilisateur. Vos identifiants ne sont jamais partagés."],
  ["Puis-je payer en plusieurs fois ?", "Oui : la licence des offres Essentiel et Accompagné peut être réglée en 3 fois sans frais, par carte, via Stripe."],
];

const FAQ_MORE: [string, string][] = [
  ["Que se passe-t-il quand je vends un véhicule ?", "La vente payée passe le véhicule en « Vendu / Livré » au livre de police, avec sa date, son acquéreur et son prix ; la marge nette se calcule et la garantie choisie s'ouvre seule."],
  ["Y a-t-il une période d'essai ?", "Non. La démo interactive, ouverte à tous sans inscription, montre le principe de fonctionnement. Votre accès complet s'ouvre dès que votre paiement est validé."],
];
const CHIPS = ["Innovation boostée à l'IA", "Facturation électronique native", "Démo sans inscription"];

function Landing() {
  const root = useRef<HTMLDivElement>(null);
  useMarketingMotion(root);
  const [trade, setTrade] = useState(TRADE_STORIES[0]!.key);
  const story = TRADE_STORIES.find((t) => t.key === trade) ?? TRADE_STORIES[0]!;
  return (
    <div ref={root} className="public-site">
      <div className="mk-progress" aria-hidden />
      <PublicHeader />

      {/* HERO */}
      <section className="mk-hero">

        <div className="mk-wrap relative grid items-center gap-14 lg:grid-cols-[1.1fr_.9fr]">
          <div>
            <div className="mk-kicker mk-rise">Le logiciel du négoce automobile & VO</div>
            <h1 className="mk-rise d1">Vous vendez des voitures. <em>Vous ne gérez pas des tableurs.</em></h1>
            <p className="mk-lead mk-rise d2 mt-7">LENK OS tient votre livre de police, votre stock, vos frais d'atelier et vos démarches SIV, et vous dit chaque matin ce que chaque véhicule vous a coûté, ce qu'il vous rapportera et ce qui dort sur le parc. Ce n'est pas un ERP généraliste : c'est un outil construit pour le négoce VO.</p>
            <div className="mk-rise d3 mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link to="/app" search={{ demo: true }}>Essayer la démo gratuite<ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link to="/tarifs">Voir les offres</Link></Button>
            </div>
            <ul className="mk-rise d4 mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">{CHIPS.map((c) => <li key={c} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-primary" />{c}</li>)}</ul>
          </div>
          <div className="mk-rise d3 relative">
            <figure className="overflow-hidden rounded-2xl shadow-2xl">
              <Photo id={HERO_PHOTO.id} w={1200} eager srcSet={`${PHOTO(HERO_PHOTO.id, 700)} 700w, ${PHOTO(HERO_PHOTO.id, 1200)} 1200w`} sizes="(min-width: 1024px) 45vw, 100vw" alt={HERO_PHOTO.alt} className="aspect-[4/3] w-full object-cover" />
              <figcaption className="sr-only">Photo : {HERO_PHOTO.credit} / Unsplash</figcaption>
            </figure>
            <div className="mk-float relative z-10 -mt-14 ml-auto w-[88%] sm:-mt-20 lg:-mt-16 lg:mr-[-1.5rem] lg:w-[82%]">
            <div className="mk-card shadow-2xl" aria-label="Aperçu du cockpit, données fictives">
              <div className="flex items-center justify-between text-xs text-muted-foreground"><span className="flex items-center gap-2"><CarFront className="h-4 w-4 text-primary" />Tableau de bord · samedi 8 h 30</span><span>données fictives</span></div>
              <p className="mt-6 text-sm text-muted-foreground">Marge nette commerciale du mois</p>
              <p className="mt-1 font-semibold tabular" style={{ fontSize: 44, fontFamily: "var(--font-display)" }}><CountUp to={6550} decimals={2} /> <span className="text-2xl text-muted-foreground">€</span></p>
              <div className="mk-bar mt-5" aria-hidden><i style={{ "--w": "66%", background: "var(--primary)" } as React.CSSProperties} /></div>
              <div className="mt-2 flex justify-between text-xs"><span className="text-warning">Rotation 35 j</span><span className="text-primary">Taux de marge 16,6 %</span></div>
              <div className="mt-6 grid grid-cols-3 gap-3 text-center text-xs">
                {[["En stock", "3"], ["À l'atelier", "1"], ["DA à faire", "2"]].map(([l, v]) => <div key={l} className="rounded-lg bg-background p-3"><div className="text-lg font-semibold tabular">{v}</div><div className="text-muted-foreground">{l}</div></div>)}
              </div>
            </div>
            </div>
          </div>
        </div>
      </section>

      {/* GALERIE */}
      <section className="mk-section !pt-4" aria-label="Pour quels négoces">
        <div className="mk-wrap grid gap-5 md:grid-cols-3">
          {GALLERY.map((g, i) => (
            <Reveal key={g.id} delay={i * 80}>
              <figure className="group overflow-hidden rounded-2xl border bg-card">
                <div className="overflow-hidden">
                  <Photo id={g.id} w={900} alt={g.alt} className="aspect-[4/3] w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                </div>
                <figcaption className="p-5">
                  <h3 className="text-lg font-semibold">{g.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{g.text}</p>
                  <p className="mt-3 text-[11px] text-muted-foreground">Photo : {g.credit} / Unsplash</p>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </section>

      {/* MÉTIERS */}
      <div className="mk-marquee" aria-label="Activités couvertes"><div>{[...TRADES, ...TRADES].map((t, i) => <span key={`${t.key}-${i}`}>{t.label}</span>)}</div></div>

      {/* AVANT / APRÈS */}
      <section className="mk-section">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Votre quotidien, transformé</div><h2 className="mk-h2 wide">Plus de ventes. Moins de paperasse.</h2><p className="mk-lead mt-6">Un négociant passe trop de temps à tenir son registre, recalculer ses marges et courir après ses démarches. Voici ce qui change, concrètement.</p></Reveal>
          <div className="mt-14 overflow-hidden rounded-2xl border bg-card">
            <div className="mk-row !border-t-0 bg-background text-xs font-semibold uppercase tracking-widest"><div className="!no-underline flex items-center gap-2 text-muted-foreground" style={{ textDecoration: "none" }}><X className="h-4 w-4" />Aujourd'hui</div><div className="flex items-center gap-2 text-primary"><Check className="h-4 w-4" />Avec LENK OS</div></div>
            {BEFORE_AFTER.map(([a, b], i) => <Reveal key={a} delay={i * 60}><div className="mk-row"><div>{a}</div><div className="font-medium">{b}</div></div></Reveal>)}
          </div>
        </div>
      </section>

      {/* PAS UN ERP GÉNÉRIQUE */}
      <section className="mk-section mk-dark">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Pas un ERP généraliste</div><h2 className="mk-h2 wide">Un outil qui parle votre métier.</h2><p className="mk-lead mt-6">Un logiciel de gestion classique vous demande de vous adapter à lui. LENK OS fait l'inverse : il se règle sur votre parc, vos canaux d'achat, votre régime de TVA et vos obligations de revendeur.</p></Reveal>
          <div role="tablist" aria-label="Choisissez votre métier" className="mt-12 flex flex-wrap gap-2">
            {TRADE_STORIES.map((t) => <button key={t.key} role="tab" aria-selected={trade === t.key} className="mk-tab" style={trade === t.key ? { background: "var(--primary-foreground)", color: "var(--primary)" } : { background: "transparent", color: "var(--primary-foreground)", borderColor: "color-mix(in oklab,var(--primary-foreground) 30%,transparent)" }} onClick={() => setTrade(t.key)}>{t.label}</button>)}
          </div>
          <div key={story.key} className="mk-rise mt-10 grid gap-5 md:grid-cols-3">
            {story.points.map((p) => <div key={p} className="rounded-2xl border p-7 text-[15px] leading-relaxed" style={{ borderColor: "color-mix(in oklab,var(--primary-foreground) 22%,transparent)" }}><BadgeCheck className="mb-4 h-6 w-6" />{p}</div>)}
          </div>
          <p className="mt-8 text-sm opacity-70">Vous indiquez vos activités à l'inscription (négoce VO, dépôt-vente, import, utilitaires, deux-roues…) : rappels réglementaires et réglages s'adaptent automatiquement.</p>
        </div>
      </section>

      {/* PARE-FEU */}
      <section id="pare-feu" className="mk-section">
        <div className="mk-wrap grid items-center gap-14 lg:grid-cols-2">
          <Reveal><div className="mk-kicker">Pare-feu fiscal</div><h2 className="mk-h2">Votre solde n'est pas votre revenu.</h2><p className="mk-lead mt-6">Entre le solde du compte et ce que vous pouvez réellement vous verser, il y a l'URSSAF, la TVA, l'impôt et un matelas de sécurité. LENK OS les sépare pour vous, et prévoit votre trésorerie à 90 jours.</p>
            <ul className="mt-8 space-y-3 text-[15px]">{["Provisions fiscales et sociales calculées selon votre statut", "Prévision de trésorerie sur 90 jours", "Conseiller fiscal IA qui connaît votre activité"].map((t) => <li key={t} className="flex gap-3"><Check className="mt-1 h-4 w-4 shrink-0 text-primary" />{t}</li>)}</ul></Reveal>
          <Reveal kind="scale"><div className="mk-card">
            <div className="flex justify-between text-sm"><span>Solde bancaire</span><strong className="tabular"><CountUp to={49091.19} decimals={2} suffix=" €" /></strong></div>
            {[["URSSAF & charges", "22%", "var(--warning)"], ["TVA à reverser", "14%", "var(--warning)"], ["Matelas de sécurité", "10%", "var(--warning)"], ["Disponible pour vous", "54%", "var(--primary)"]].map(([l, w, c]) => <div key={l} className="mt-5"><div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>{l}</span><span>{w}</span></div><div className="mk-bar"><i style={{ "--w": w, background: c } as React.CSSProperties} /></div></div>)}
            <p className="mt-6 text-xs text-muted-foreground">Illustration, données fictives. Les taux sont à régler selon votre situation.</p>
          </div></Reveal>
        </div>
      </section>

      {/* APERÇU PRODUIT */}
      <section className="mk-section !pt-0">
        <div className="mk-wrap">

          <Reveal><p className="mk-lead mt-8 max-w-3xl">Une seule vue pour piloter : ventes, marges, stock immobilisé, rotation, charges et trésorerie. Pas besoin d'être comptable pour comprendre où en est votre négoce.</p></Reveal>
        </div>
      </section>

      {/* DICTÉE VOCALE */}
      <section className="mk-section mk-dark overflow-hidden">
        <div className="mk-wrap grid items-center gap-14 lg:grid-cols-2">
          <Reveal>
            <div className="mk-kicker">Livre de police</div>
            <h2 className="mk-h2 wide">Un véhicule sans vendeur identifié ? Signalé.</h2>
            <p className="mk-lead mt-6">Chaque véhicule acheté, repris ou reçu en dépôt prend son numéro de police dans l'ordre. Si l'identité du vendeur ou son justificatif manque, LENK OS le signale avant le contrôle, pas après.</p>
            <ul className="mt-8 space-y-3 text-[15px]">{["Numéro de police attribué par la base de données, jamais à la main", "Déclaration d'achat SIV créée d'office, échéance à 15 jours", "VIN contrôlé (17 caractères, sans I, O ni Q)", "Coût de revient et marges recalculés à chaque frais d'atelier"].map((t) => <li key={t} className="flex gap-3"><Check className="mt-1 h-4 w-4 shrink-0" />{t}</li>)}</ul>
            <p className="mt-8 text-sm opacity-75">Le stock se consulte aussi sur téléphone, pour répondre à un client depuis le parc.</p>
          </Reveal>
          <Reveal kind="scale" className="flex justify-center">
            <div className="w-[290px] rounded-[2.2rem] border-[7px] p-4 shadow-2xl" style={{ borderColor: "color-mix(in oklab,var(--primary-foreground) 85%,transparent)", background: "var(--background)", color: "var(--foreground)" }} aria-label="Aperçu d'une alerte du livre de police, données fictives">
              <div className="mx-auto mb-4 h-1.5 w-16 rounded-full bg-border" />
              <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground"><CarFront className="h-5 w-5" /></span><div><p className="text-sm font-semibold">VO-2026-009 · Peugeot 3008</p><p className="text-[11px] text-muted-foreground">Entrée au parc · achat particulier</p></div></div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px]">{[["Achat", "16 800 €"], ["Atelier", "640 €"], ["Revient", "17 440 €"]].map(([l, v]) => <div key={l} className="rounded-md bg-card p-2"><div className="font-semibold tabular">{v}</div><div className="text-muted-foreground">{l}</div></div>)}</div>
              <p className="mt-4 rounded-lg bg-card p-3 text-xs leading-relaxed">GL-582-WR · VF3MCYHZJLS849301 · 74 000 km</p>
              <div className="mt-4 rounded-xl border-l-4 border-primary bg-card p-3"><p className="flex items-center gap-1.5 text-[11px] font-semibold text-primary"><Bell className="h-3.5 w-3.5" />Livre de police</p><p className="mt-1 text-xs">Justificatif d'identité du vendeur manquant. Déclaration d'achat à faire avant le 17/11.</p></div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* TVA SUR MARGE */}
      <section id="tva-marge" className="mk-section bg-card">
        <div className="mk-wrap grid items-center gap-14 lg:grid-cols-2">
          <Reveal kind="scale"><div className="mk-card" aria-label="Aperçu du calcul de marge, données fictives">
            <div className="flex items-center justify-between text-xs text-muted-foreground"><span className="flex items-center gap-2"><Landmark className="h-4 w-4 text-primary" />Vente VO-2026-001 · Renault Clio V</span><span>données fictives</span></div>
            <div className="mt-5 space-y-2 text-xs">{[["Prix de vente TTC", "12 400 €"], ["Prix d'achat", "9 800 €"], ["Frais d'atelier", "450 €"], ["Marge brute", "2 600 €"], ["TVA sur la marge", "433,33 €"], ["Marge nette commerciale", "2 150 €"]].map(([l, v], i, a) => <div key={l} className={`flex justify-between rounded-lg bg-background p-3 ${i === a.length - 1 ? "font-semibold text-primary" : ""}`}><span>{l}</span><span className="tabular">{v}</span></div>)}</div>
            <p className="mt-4 text-xs text-muted-foreground">Facture : « Régime particulier – Biens d'occasion » + forfait carte grise</p>
          </div></Reveal>
          <Reveal>
            <div className="mk-kicker">Conformité</div><h2 className="mk-h2 wide">Votre marge, au centime, avant de vendre.</h2>
            <p className="mk-lead mt-6">Prix d'achat, frais d'atelier, prix de vente : LENK OS calcule le coût de revient, la marge brute, la TVA sur la marge et la marge nette de chaque véhicule, et ajoute le forfait carte grise à la facture.</p>
            <ul className="mt-8 space-y-3 text-[15px]">{["TVA sur marge (art. 297 A du CGI) ou franchise, selon votre régime", "Urssaf, formation professionnelle et plafond micro-entreprise suivis", "Rappels du revendeur : déclaration en préfecture, livre de police, CT de moins de 6 mois"].map((t) => <li key={t} className="flex gap-3"><Check className="mt-1 h-4 w-4 shrink-0 text-primary" />{t}</li>)}</ul>
          </Reveal>
        </div>
      </section>

      {/* FACTURATION ÉLECTRONIQUE */}
      <section id="conformite" className="mk-section bg-card">
        <div className="mk-wrap grid items-start gap-14 lg:grid-cols-2">
          <Reveal><div className="mk-kicker">Facturation électronique</div><h2 className="mk-h2 wide">Raccordé en direct à la plateforme agréée.</h2><p className="mk-lead mt-6">La facturation électronique devient obligatoire par étapes. Avec LENK OS, vous n'avez rien à brancher ni à suivre : le raccordement à une plateforme agréée (PA) est intégré et maintenu pour vous.</p>
            <Button asChild className="mt-8" variant="outline"><Link to="/tarifs">Voir ce qui est inclus<ArrowUpRight /></Link></Button></Reveal>
          <div>{[["Vous facturez", "Facture de vente VO depuis le bon de commande, mention TVA sur marge comprise."], ["LENK OS contrôle", "Mentions obligatoires, TVA, SIRET : les erreurs sont repérées avant l'envoi."], ["Transmission à la PA", "La facture part en direct vers la plateforme agréée, au bon format."], ["Statut suivi", "Vous voyez la facture « Émise par la plateforme », avec son attestation."]].map(([t, d], i) => <Reveal key={t} delay={i * 90}><div className="mk-step"><b>{i + 1}</b><h3 className="text-lg font-semibold">{t}</h3><p className="mt-1 text-sm text-muted-foreground">{d}</p></div></Reveal>)}</div>
        </div>
      </section>

      {/* TOUT-EN-UN */}
      <section id="fonctionnalites" className="mk-section">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Tout au même endroit</div><h2 className="mk-h2 wide">De l'étude au dernier règlement.</h2></Reveal>
          <div className="mk-bento mt-14">{BENTO.map((b, i) => <Reveal key={b.title} delay={(i % 3) * 80} className={b.cls ?? ""}><div className="mk-card h-full transition-transform hover:-translate-y-1"><b.icon className="h-7 w-7 text-primary" /><h3 className="mt-5 text-lg font-semibold">{b.title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{b.text}</p></div></Reveal>)}</div>
        </div>
      </section>

      {/* IA + VEILLE + ÉQUIPE */}
      <section className="mk-section">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Intelligence artificielle</div><h2 className="mk-h2 wide">Déposez une facture. LENK OS fait le reste.</h2><p className="mk-lead mt-6">Vous photographiez ou déposez la facture d'un fournisseur : l'IA la lit, remplit les champs, contrôle les totaux et la range dans vos dépenses et votre TVA (pièces, contrôle technique, carrosserie, enchères, assurances…). Vous gardez la main pour vérifier.</p></Reveal>
          <div className="mt-8"><Button asChild variant="outline"><Link to="/app" search={{ demo: true }}>Essayer la démo<ArrowUpRight /></Link></Button></div>
        </div>
      </section>
      <section className="mk-section !pt-0 bg-card">
        <div className="mk-wrap grid gap-5 pt-24 md:grid-cols-3">
          {[[Bot, "Une IA qui travaille pour vous", "Lecture de vos justificatifs, contrôle de votre livre de police et conseiller fiscal qui connaît le négoce VO. Des réponses utiles, pas du jargon, avec les sources quand elles existent."], [BookLock, "Vos obligations rappelées", "Déclaration en préfecture, livre de police, déclaration d'achat SIV, contrôle technique, plafond d'espèces : vos obligations de revendeur rappelées au bon moment, avec leur source."], [Users, "Toute votre équipe connectée", "Vendeurs, préparateurs, administratif : chacun a ses accès et voit ce qu'il a à faire ; vous suivez tout depuis votre téléphone."]].map(([I, t, d], i) => {
            const Icon = I as typeof Bot;
            return <Reveal key={String(t)} delay={i * 100}><div className="h-full rounded-2xl border p-8"><Icon className="h-8 w-8 text-primary" /><h3 className="mt-6 text-xl font-semibold">{String(t)}</h3><p className="mt-3 text-sm leading-relaxed text-muted-foreground">{String(d)}</p></div></Reveal>;
          })}
        </div>
      </section>

      {/* DÉMARRER */}
      <section className="mk-section bg-card">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Comment démarrer</div><h2 className="mk-h2 wide">Opérationnel en trois étapes.</h2><p className="mk-lead mt-6">Pas de projet informatique, pas de formation de plusieurs jours. Vous voyez, vous choisissez, vous commencez.</p></Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[["1", "Vous voyez", "Ouvrez la démo interactive, sans inscription : vous comprenez le principe en quelques minutes, avec des données fictives."], ["2", "Vous choisissez", "Créez votre compte, indiquez vos activités, puis choisissez l'offre qui vous convient et réglez par carte, en 1 ou 3 fois."], ["3", "Vous pilotez", "Votre accès s'ouvre dès le paiement validé. Avec l'offre Accompagné, un expert paramètre tout avec vous en visio."]].map(([n, t, d], i) => <Reveal key={n} delay={i * 100}><div className="h-full rounded-2xl border p-8"><span className="text-5xl font-semibold text-primary/30" style={{ fontFamily: "var(--font-display)" }}>{n}</span><h3 className="mt-4 text-xl font-semibold">{t}</h3><p className="mt-3 text-sm leading-relaxed text-muted-foreground">{d}</p></div></Reveal>)}
          </div>
        </div>
      </section>

      {/* OFFRES */}
      <section id="tarifs" className="mk-section">
        <div className="mk-wrap">
          <Reveal><div className="mk-kicker">Trois façons de démarrer</div><h2 className="mk-h2 wide">Un tarif clair. Pas de surprise.</h2><p className="mk-lead mt-6">Paiement par carte via Stripe. Licence réglable en 3 fois sans frais. Des tarifs adaptés à votre structure : négoce avec salariés, ou négociant indépendant sans salarié. Des frais de fonctionnement qui baissent avec votre fidélité. Pas de période d'essai : la démo vous montre le principe avant de vous engager.</p></Reveal>
          <div className="mt-14 grid gap-5 lg:grid-cols-3">
            {OFFERS.map((o, i) => { const p = priceFrom(o.key); return (
              <Reveal key={o.key} delay={i * 100}><div className={`mk-price h-full ${o.highlight ? "hl" : ""}`}>
                {o.highlight && <span className="absolute -top-3 left-8 rounded-full bg-warning px-3 py-1 text-[11px] font-bold text-white">RECOMMANDÉ</span>}
                <span className="muted text-xs">{o.tag}</span><h3 className="mt-2 text-2xl font-semibold">{o.name}</h3>
                <p className="muted mt-5 text-xs font-semibold uppercase tracking-widest">À partir de</p>
                <p className="mt-1 text-4xl font-semibold tabular" style={{ fontFamily: "var(--font-display)" }}>{p.main}</p>
                <p className="muted mt-1 text-sm">{p.sub}</p>{p.extra && <p className="muted mt-2 text-xs">{p.extra}</p>}
                <Button asChild className="mt-7" variant={o.highlight ? "secondary" : "default"}><Link to="/tarifs">Voir le détail<ArrowRight /></Link></Button>
              </div></Reveal>); })}
          </div>
          <p className="mt-6 text-xs text-muted-foreground">Prix TTC. TVA non applicable, art. 293 B du CGI.</p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mk-section bg-card">
        <div className="mk-wrap grid gap-14 lg:grid-cols-[.8fr_1.2fr]">
          <Reveal><div className="mk-kicker">Questions fréquentes</div><h2 className="mk-h2">Avant de vous lancer.</h2></Reveal>
          <Accordion type="single" collapsible>{[...FAQ, ...FAQ_MORE].map(([q, a], i) => <AccordionItem value={String(i)} key={q}><AccordionTrigger className="text-left">{q}</AccordionTrigger><AccordionContent className="text-muted-foreground">{a}</AccordionContent></AccordionItem>)}</Accordion>
        </div>
      </section>

      {/* CTA FINAL */}
      <section className="mk-section mk-dark relative overflow-hidden text-center">
        <div className="mk-wrap relative flex flex-col items-center">
          <Reveal><TrendingUp className="mx-auto mb-6 h-10 w-10" /><h2 className="mk-h2 wide mx-auto">Reprenez la main sur votre parc.</h2><p className="mk-lead mx-auto mt-6">Testez la démo en deux minutes, sans inscription. Vous verrez tout de suite ce que ça change.</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3"><Button asChild size="lg" variant="secondary"><Link to="/app" search={{ demo: true }}>Essayer la démo<ArrowRight /></Link></Button><Button asChild size="lg" variant="outline" className="!bg-transparent !text-primary-foreground"><Link to="/tarifs">Choisir mon offre</Link></Button></div>
            <p className="mt-6 flex items-center justify-center gap-2 text-xs opacity-70"><Smartphone className="h-3.5 w-3.5" />Fonctionne sur ordinateur, tablette et téléphone</p></Reveal>
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}
