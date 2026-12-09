import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calculator,
  Flame,
  Inbox,
  Megaphone,
  Package,
  Percent,
  ShoppingBag,
  Sparkles,
  Tag,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { PublicHeader } from "@/components/public/PublicHeader";
import { PublicFooter } from "@/components/public/PublicFooter";
import { TRADES } from "@/lib/trades";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Le logiciel de gestion des artisans et créateurs",
      "LENK OS Artisans & Créateurs : commandes, précommandes du site, fabrication et lots, stock de matières, coût de revient et marges, factures, livre des recettes et URSSAF. Pensé pour celles et ceux qui fabriquent et vendent.",
    ),
  component: Landing,
});

/* Photos libres de droits (licence Unsplash), servies par le CDN Unsplash. */
const PHOTO = (id: string, w = 1400) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=75`;
/** Photo avec repli : si l'image ne se charge pas, un fond doux la remplace, jamais d'icône cassée. */
function Photo({
  id,
  w,
  alt,
  className,
  eager,
}: {
  id: string;
  w: number;
  alt: string;
  className: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${className} bg-gradient-to-br from-muted to-accent`}
      />
    );
  return (
    <img
      src={PHOTO(id, w)}
      srcSet={`${PHOTO(id, Math.round(w / 2))} ${Math.round(w / 2)}w, ${PHOTO(id, w)} ${w}w`}
      sizes="(min-width: 768px) 50vw, 100vw"
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
    />
  );
}

const FEATURES = [
  {
    icon: ShoppingBag,
    title: "Commandes et factures",
    text: "Une commande payée reçoit son numéro de facture tout seul. La facture PDF part par e-mail à la cliente, et le livre des recettes se remplit sans que vous y pensiez.",
  },
  {
    icon: Inbox,
    title: "Précommandes et liste d'attente",
    text: "Votre site lit le stock restant et envoie les réservations dans le logiciel. Plus de précommande acceptée sur un coffret déjà épuisé.",
  },
  {
    icon: Flame,
    title: "Fabrication et numéros de lot",
    text: "Chaque fabrication reçoit son numéro de lot. Quand un lot est prêt à vendre, les matières de la recette sont retirées du stock, une seule fois.",
  },
  {
    icon: Package,
    title: "Coût de revient et marge",
    text: "Cire, parfum, mèche, emballage, part des moules : le coût réel de chaque création se calcule depuis vos prix d'achat, avec la marge après URSSAF.",
  },
  {
    icon: Calculator,
    title: "Calculateur bougies & fondants",
    text: "Volume du moule, densité, taux de parfum : vous savez exactement quoi peser, et la recette s'enregistre en un clic.",
  },
  {
    icon: Tag,
    title: "Tests et étiquetage",
    text: "Tests de combustion avec diagnostic de la mèche, mentions CLP par produit : les obligations des produits parfumés, sans tableur.",
  },
  {
    icon: Percent,
    title: "URSSAF et micro-entreprise",
    text: "Le montant à déclarer chaque mois, la date limite et le plafond restant sont calculés pour vous, avec vos taux (ACRE, versement libératoire).",
  },
  {
    icon: Megaphone,
    title: "Réseaux sociaux et publicités",
    text: "Calendrier Instagram et TikTok, statistiques, abonnés, campagnes : vous voyez ce qui fait vraiment vendre.",
  },
  {
    icon: Wallet,
    title: "Mon mois, chaque matin",
    text: "Ce qu'il vous manque pour votre objectif, les commandes à préparer, ce qu'il faut refabriquer ou racheter : tout arrive dans un résumé par e-mail.",
  },
];

const FAQ = [
  {
    q: "Je n'ai pas encore mon SIRET, je peux commencer ?",
    a: "Oui. Le SIRET est facultatif à l'inscription : vous l'ajoutez dans les paramètres dès que vous le recevez. En attendant, vos factures indiquent « SIRET en cours d'attribution ».",
  },
  {
    q: "Je travaille seule, sans salarié.",
    a: "C'est le cas le plus courant. Le menu ne montre que ce dont vous avez besoin : les écrans d'équipe n'apparaissent que si vous déclarez des salariés.",
  },
  {
    q: "Mon activité n'est pas la bougie.",
    a: "LENK OS Artisans & Créateurs convient aussi aux savons, bijoux, céramique, couture, papeterie, maroquinerie, déco ou épicerie fine. Les écrans propres aux bougies (tests de combustion, calculateur de coulée) se masquent si vous n'en avez pas besoin.",
  },
  {
    q: "J'ai déjà un site ou une boutique en ligne.",
    a: "Votre site peut se brancher sur LENK OS pour lire le stock et envoyer les précommandes, la liste d'attente et les demandes de devis. Vous gardez votre site.",
  },
];

function Landing() {
  return (
    <div className="public-site min-h-screen">
      <PublicHeader />
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-14 md:grid-cols-2 md:pt-20">
          <div>
            <span className="section-kicker">LENK OS · ARTISANS & CRÉATEURS</span>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight md:text-5xl">
              Vous créez de vos mains.
              <br />
              Le logiciel s'occupe du reste.
            </h1>
            <p className="mt-5 max-w-2xl text-base text-muted-foreground md:text-lg">
              Commandes, précommandes de votre site, fabrication, stock de matières, coût de
              revient, factures, livre des recettes et URSSAF : tout ce que vous teniez dans des
              tableurs, au même endroit, et à jour tout seul.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/auth" search={{ mode: "signup" }}>
                  Créer mon atelier <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/app" search={{ demo: true }}>
                  Voir la démo
                </Link>
              </Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Fonctionne sur ordinateur, tablette et téléphone.
            </p>
          </div>
          <Photo
            id="photo-1712148272589-b1e99437a7a0"
            w={1200}
            eager
            alt="Bougie artisanale allumée sur une table, à côté d'un vase"
            className="aspect-[4/5] w-full rounded-2xl shadow-lg"
          />
        </section>

        <section aria-hidden="true" className="mx-auto max-w-6xl px-5">
          <Photo
            id="photo-1624479163091-3c000402218d"
            w={1800}
            alt=""
            className="h-56 w-full rounded-2xl md:h-72"
          />
        </section>

        <section id="fonctionnalites" className="mx-auto max-w-6xl px-5 py-16">
          <span className="section-kicker">CE QUI CHANGE</span>
          <h2 className="mt-3 text-3xl font-semibold">
            Plus de temps pour créer. Moins de paperasse.
          </h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border bg-card p-6">
                <f.icon className="h-6 w-6 text-primary" aria-hidden="true" />
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section
          id="metiers"
          className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[1fr_1.2fr]"
        >
          <Photo
            id="photo-1519233181562-35b0b8bb2b1d"
            w={1000}
            alt="Mains d'une céramiste façonnant un bol sur un tour de potier"
            className="aspect-square w-full rounded-2xl"
          />
          <div>
            <span className="section-kicker">POUR QUI</span>
            <h2 className="mt-3 text-3xl font-semibold">Un outil qui parle votre métier.</h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">
              Vous indiquez vos activités à l'inscription : le menu et les rappels réglementaires
              s'adaptent.
            </p>
            <ul className="mt-8 flex flex-wrap gap-2">
              {TRADES.map((t) => (
                <li key={t.key} className="rounded-full border px-4 py-2 text-sm">
                  {t.label}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="boutique" className="mx-auto max-w-6xl px-5 py-16">
          <div className="grid items-center gap-8 overflow-hidden rounded-2xl border bg-card md:grid-cols-2">
            <Photo
              id="photo-1575833949203-ade5a03eb82c"
              w={1000}
              alt="Bougies artisanales et leur boîte cadeau prêtes à être envoyées"
              className="h-full min-h-64 w-full"
            />
            <div className="p-8 md:p-10">
              <Sparkles className="h-6 w-6 text-primary" aria-hidden="true" />
              <h2 className="mt-4 text-2xl font-semibold">
                Votre site et votre logiciel se parlent.
              </h2>
              <p className="mt-3 max-w-2xl text-muted-foreground">
                Le stock affiché sur votre site est toujours juste. Chaque précommande, inscription
                en liste d'attente ou demande de devis arrive dans LENK OS, et vous êtes prévenue
                par e-mail. Une précommande devient une commande en un clic.
              </p>
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl px-5 py-16">
          <span className="section-kicker">QUESTIONS FRÉQUENTES</span>
          <h2 className="mt-3 text-3xl font-semibold">Avant de commencer</h2>
          <Accordion type="single" collapsible className="mt-6">
            {FAQ.map((f) => (
              <AccordionItem key={f.q} value={f.q}>
                <AccordionTrigger>{f.q}</AccordionTrigger>
                <AccordionContent>{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-20 pt-6 text-center">
          <Photo
            id="photo-1763888476830-75c71621c0bc"
            w={1600}
            alt="Collection de bougies piliers faites main"
            className="mb-10 h-48 w-full rounded-2xl md:h-64"
          />
          <BookOpen className="mx-auto h-7 w-7 text-primary" aria-hidden="true" />
          <h2 className="mt-4 text-3xl font-semibold">Reprenez la main sur votre atelier.</h2>
          <p className="mt-3 text-muted-foreground">
            Accès anticipé : les tarifs seront dévoilés au lancement.
          </p>
          <Button asChild size="lg" className="mt-6">
            <Link to="/auth" search={{ mode: "signup" }}>
              Créer mon atelier <ArrowRight />
            </Link>
          </Button>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
