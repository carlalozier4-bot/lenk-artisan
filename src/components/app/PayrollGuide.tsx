import type { ReactNode } from "react";
import { Panel } from "./ui";

type Block = { title: string; intro?: string; steps: { t: string; d: ReactNode }[] };
const BLOCKS: Block[] = [
  { title: "1. Une seule fois : préparer l’entreprise et les salariés", steps: [
    { t: "Renseignez les paramètres de l’entreprise", d: "Plus bas, « Paramètres de paie » : code APE, organisme de recouvrement (Urssaf), convention collective (IDCC), taux d’accident du travail notifié par la Carsat, prévoyance et mutuelle de la convention des services de l’automobile (IDCC 1090), jour de paie. Sans eux, le bulletin porte un avertissement et des mentions obligatoires manquent." },
    { t: "Complétez la fiche de chaque salarié", d: "N° de sécurité sociale, emploi et classification, date d’entrée, taux horaire ou journalier (jamais en dessous du SMIC), taux de prélèvement à la source. Ce taux est transmis par l’administration fiscale : sans lui, appliquez le taux neutre en attendant." },
    { t: "Avant l’arrivée du salarié", d: "Déclaration préalable à l’embauche (DPAE) au plus tôt 8 jours avant, contrat de travail écrit, inscription au registre unique du personnel." },
  ] },
  { title: "2. Chaque mois : établir des fiches de paie valides", steps: [
    { t: "Pointage et absences à jour", d: "Les heures pointées et les absences (congés, maladie, accident du travail) alimentent le bulletin du mois. Une absence oubliée = un bulletin faux." },
    { t: "Primes et paniers", d: "Prime d’assiduité : montant mensuel réglé sur la fiche du salarié ; elle est soumise à cotisations et réduite des jours d’absence non rémunérée. Pour qu’elle soit valable, ses conditions doivent figurer au contrat, à la convention collective ou à un usage de l’entreprise. Panier repas : saisi dans les indemnités ; exonéré jusqu’à la limite par repas (10,40 € en 2026 pour un repas sur chantier hors locaux, à faire confirmer par votre comptable), le surplus est soumis à cotisations. L’exonération suppose que le salarié ne puisse pas rentrer déjeuner." },
    { t: "Calculez les bulletins", d: "Le bouton « Calculer » enregistre un brouillon par salarié. Un brouillon n’est jamais à remettre au salarié." },
    { t: "Lisez les « Points à vérifier » de chaque bulletin", d: "Taux sous le SMIC, n° de sécurité sociale douteux, taux AT/MP absent, taux de l’année pas encore publié, semaine au-delà de 48 h… Corrigez la fiche ou le pointage, puis recalculez." },
    { t: "Validez le bulletin", d: "La validation le fige : plus de modification, et il entre dans la comptabilité (journal de paie). En cas d’erreur ensuite, on régularise sur le mois suivant ; ne cherchez pas à réécrire un bulletin remis." },
    { t: "Remettez-le au salarié", d: "Téléchargez le PDF. La remise sous forme électronique est possible sauf opposition du salarié ; sinon, version papier. Gardez un double pendant 5 ans ; le salarié doit conserver le sien sans limitation de durée." },
    { t: "Payez le net à la date indiquée", d: "La date de paiement figure sur le bulletin (jour de paie réglé dans les paramètres) : virement à cette date, et mensuel au minimum." },
  ] },
  { title: "3. Chaque mois : déposer la DSN (déclaration sociale nominative)", intro: "Toute entreprise qui emploie un salarié doit déposer une DSN chaque mois, au plus tard le 15 du mois suivant (le 5 à partir de 50 salariés). Elle remplace les anciennes déclarations Urssaf, caisses de retraite et de congés. Le paiement des cotisations suit la même échéance.", steps: [
    { t: "Vous la déposez vous-même sur net-entreprises.fr", d: "Le dirigeant dépose la DSN directement sur le site net-entreprises.fr. À l’inscription, vérifiez quel mode de dépôt le site propose pour votre entreprise : un fichier produit par un logiciel de paie compatible DSN, ou une saisie en ligne selon votre profil. LENK OS ne génère pas ce fichier : il prépare les montants et identités à reporter. Si le site exige un fichier que vous ne pouvez pas produire, deux solutions : votre expert-comptable comme tiers déclarant, ou un service simplifié de l’Urssaf (Tese, éligibilité à vérifier)." },
    { t: "Ouvrez votre compte sur net-entreprises.fr", d: "Inscrivez l’entreprise (SIRET) et activez la déclaration DSN. Gardez sous la main les identifiants des organismes (Urssaf, caisse de congés payés, retraite complémentaire, prévoyance) : ils sont demandés à la déclaration." },
    { t: "Utilisez la fiche « Préparation DSN » ci-dessous", d: "Elle liste, par salarié et par organisme, les montants et identités à transmettre, les points bloquants et les arrêts de travail à signaler (sous 5 jours ouvrés). Envoyez-la telle quelle à celui qui dépose." },
    { t: "Contrôlez le compte rendu", d: "Après le dépôt, lisez les comptes rendus sur net-entreprises.fr ; une anomalie bloquante doit être corrigée et redéposée rapidement. Aide : 0 806 800 700 (Net-Entreprises)." },
  ] },
  { title: "4. Ce que LENK OS ne fait pas encore : à faire contrôler", steps: [
    { t: "Mensualisation : vérifiée sur votre contrat", d: "Le salaire est lissé sur 151,67 h par mois pour 35 h par semaine (réglage « Salaire mensualisé » dans les paramètres) ; seules les absences non rémunérées sont déduites et les heures supplémentaires sont payées en plus, par tranche, d’après les pointages de chaque semaine. Une semaine à cheval sur deux mois est comptée avec les heures pointées dans le mois : les heures supplémentaires d’une telle semaine sont à contrôler. Temps partiel : la durée du contrat est prise en compte, mais les heures complémentaires ne sont pas gérées." },
    { t: "Cas particuliers", d: "Temps partiel : heures complémentaires majorées à 10 % jusqu’au dixième de la durée du contrat, 25 % au-delà (limite du tiers si un accord de branche le prévoit, à cocher dans les paramètres). Fin de contrat et solde de tout compte : saisissez les éléments (indemnités, congés) dans la fiche du salarié, « Éléments particuliers » ; LENK OS ne calcule pas ces indemnités à votre place. Saisie sur salaire : vous saisissez le montant retenu, après avoir calculé la fraction saisissable ; LENK OS ne contrôle pas ce calcul. Apprentis et contrats de professionnalisation : non calculés, à faire établir par un professionnel. Forfaits jours et primes propres à la convention collective : non gérés." },
    { t: "Taux et fiabilité", d: "Les taux 2026 viennent de sources publiques et sont datés sur chaque bulletin. À chaque 1er janvier (et 1er juin pour le SMIC), vérifiez qu’ils sont à jour avant de valider." },
  ] },
];

/** Pas à pas déroulant : du paramétrage au dépôt de la DSN, pour que le dirigeant établisse ses bulletins et ses déclarations lui-même. */
export function PayrollGuide() {
  return (
    <Panel title="Guide pas à pas : fiches de paie et DSN" subtitle="Déroulez les étapes dans l’ordre. Les points marqués « à contrôler » sont des limites réelles du logiciel." className="mb-6">
      <div className="divide-y">
        {BLOCKS.map((b, i) => (
          <details key={b.title} className="group p-4" open={i === 1}>
            <summary className="cursor-pointer select-none font-medium marker:text-primary">{b.title}</summary>
            {b.intro && <p className="mt-2 text-sm text-muted-foreground">{b.intro}</p>}
            <ol className="mt-3 space-y-3 text-sm">
              {b.steps.map((s, k) => (
                <li key={s.t} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{k + 1}</span><div><div className="font-medium">{s.t}</div><div className="text-muted-foreground">{s.d}</div></div></li>
              ))}
            </ol>
          </details>
        ))}
      </div>
    </Panel>
  );
}
