import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicHeader } from "@/components/public/PublicHeader";
import { pageHead } from "@/lib/page-head";
import { TERMS_EDITOR as E, TERMS_VERSION_LABEL } from "@/lib/terms";

export const Route = createFileRoute("/cgu")({
  head: () => pageHead("Conditions générales d’utilisation", "Conditions d’utilisation de LENK OS et protection des données personnelles."),
  component: Cgu,
});

const SUBPROCESSORS: { name: string; href: string; role: string; data: string; place: string; guarantees: string }[] = [
  { name: "Supabase", href: "https://supabase.com/docs/guides/security/gdpr-compliance", role: "Base de données, connexion des utilisateurs, stockage des photos", data: "Toutes les données saisies", place: "Paris (Union européenne)", guarantees: "Accord de traitement des données (DPA)" },
  { name: "Netlify", href: "https://www.netlify.com/pdf/netlify-dpa.pdf", role: "Hébergement de l’application et des fonctions serveur", data: "Données qui transitent lors de l’utilisation", place: "Hors UE possible", guarantees: "Accord de traitement ; cadre UE–États-Unis puis clauses types" },
  { name: "Stripe", href: "https://stripe.com/en-lv/legal/dpa", role: "Paiement des abonnements et des packs de lectures IA", data: "Identité du dirigeant, e-mail, moyen de paiement (saisi chez Stripe)", place: "États-Unis et monde", guarantees: "Accord de traitement ; cadre UE–États-Unis et clauses types" },
  { name: "Anthropic", href: "https://www.anthropic.com/legal/data-processing-addendum", role: "Lecture IA des justificatifs, brouillons de courrier", data: "Contenu des documents envoyés à l’analyse", place: "Hors UE possible", guarantees: "Accord de traitement ; clauses types ; pas d’entraînement des modèles sur les contenus des clients" },
  { name: "Resend", href: "https://resend.com", role: "Envoi d’e-mails (devis, relances, invitations)", data: "Adresse e-mail et contenu des messages", place: "Selon le prestataire", guarantees: "Accord de traitement du prestataire" },
];

function Cgu() {
  return (
    <div className="public-site min-h-screen">
      <PublicHeader />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-10 text-sm leading-relaxed">
        <div>
          <span className="section-kicker">LENK OS</span>
          <h1 className="mt-2 text-3xl font-semibold">Conditions générales d’utilisation</h1>
          <p className="mt-2 text-muted-foreground">{TERMS_VERSION_LABEL}</p>
        </div>
        <p role="note" className="rounded-md border border-border p-3">
          Version provisoire, en cours de relecture juridique. Les autres articles (durée, responsabilité) seront ajoutés dans la version définitive ; vous serez alors invité à la ré-accepter.
        </p>

        <section className="space-y-2">
          <h2 className="text-xl font-semibold">Article 1 — Objet et acceptation</h2>
          <p>Les présentes conditions encadrent l’utilisation de LENK OS, logiciel de gestion pour entreprises du bâtiment, édité par {E.name} (l’« Éditeur »). Pour créer un compte ou continuer à utiliser le service, l’utilisateur les accepte en cochant la case prévue à cet effet. L’Éditeur conserve la date et l’heure de cette acceptation, ainsi que la version acceptée.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Article 2 — Protection des données personnelles</h2>
          <p><strong>2.1 Rôles.</strong> Pour les données que le Client saisit ou fait saisir dans LENK OS (fiches clients, fiches salariés, intervenants extérieurs, pointages, photos de chantier, devis et factures), le Client est responsable du traitement et l’Éditeur agit comme sous-traitant au sens de l’article 28 du RGPD. Pour les données de compte du Client (identité du dirigeant, e-mail de connexion, facturation de l’abonnement), l’Éditeur est responsable du traitement.</p>
          <p><strong>2.2 Données et finalités.</strong> Les données sont traitées uniquement pour fournir le service : gestion commerciale et financière des chantiers, suivi du temps de travail, photos de chantier, lecture assistée des justificatifs. Elles comprennent l’identité et les coordonnées des personnes, les informations d’emploi et de sécurité des salariés, les horaires de pointage, les photos de chantier avec leur date, leur heure et, si l’utilisateur l’autorise, leur position, ainsi que les pièces de conformité et les coordonnées bancaires des sous-traitants. L’Éditeur ne les utilise pas pour son propre compte, ne les vend pas et ne les utilise pas pour entraîner des modèles d’intelligence artificielle.</p>
          <div>
            <p><strong>2.3 Engagements de l’Éditeur.</strong> L’Éditeur s’engage à :</p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>traiter les données sur instruction documentée du Client, les présentes conditions et l’usage du logiciel valant instructions ;</li>
              <li>garantir la confidentialité des personnes autorisées à accéder aux données ;</li>
              <li>cloisonner les données par entreprise et par rôle, chiffrer les échanges, et limiter l’accès des salariés et des intervenants externes aux seules fonctions que le Client active ; les pointages et les photos de chantier ne sont plus modifiables après leur envoi ;</li>
              <li>aider le Client, sur demande, à répondre aux demandes d’exercice de droits des personnes et à réaliser ses analyses d’impact ;</li>
              <li>notifier au Client toute violation de données dans les meilleurs délais et, sauf cas exceptionnel, sous 48 heures après en avoir eu connaissance ;</li>
              <li>à la fin du contrat, restituer les données sur demande puis les supprimer sous {E.deletionDays} jours, sauf obligation légale de conservation, les sauvegardes étant purgées selon leur rotation ;</li>
              <li>fournir les informations nécessaires pour démontrer le respect de ces obligations et permettre un audit raisonnable, {E.auditNotice}.</li>
            </ul>
          </div>
          <p><strong>2.4 Sous-traitants ultérieurs.</strong> Le Client autorise de manière générale le recours aux sous-traitants listés ci-dessous. L’Éditeur leur impose des obligations équivalentes et reste responsable envers le Client de leur exécution. Il informe le Client de tout ajout ou remplacement au moins 30 jours à l’avance, par e-mail ou dans l’application. Le Client peut s’y opposer pour un motif légitime pendant ce délai ; à défaut de solution, il peut résilier le service concerné.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-xs">
              <thead><tr className="border-b border-border">{["Prestataire", "Rôle dans LENK OS", "Données concernées", "Lieu de traitement", "Garanties"].map((h) => <th key={h} className="p-2 font-semibold">{h}</th>)}</tr></thead>
              <tbody>
                {SUBPROCESSORS.map((s) => (
                  <tr key={s.name} className="border-b border-border align-top">
                    <td className="p-2 font-medium"><a href={s.href} target="_blank" rel="noopener noreferrer" className="underline">{s.name}</a></td>
                    <td className="p-2">{s.role}</td><td className="p-2">{s.data}</td><td className="p-2">{s.place}</td><td className="p-2">{s.guarantees}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p><strong>2.5 Transferts hors Union européenne.</strong> Les données de la base sont hébergées dans l’Union européenne (région de Paris). Certains sous-traitants peuvent traiter des données hors de l’Union, notamment aux États-Unis. Ces transferts reposent sur le cadre de protection des données UE–États-Unis (Data Privacy Framework) lorsque le prestataire y est certifié, ou sur les clauses contractuelles types de la Commission européenne.</p>
          <p><strong>2.6 Obligations du Client.</strong> Le Client informe ses salariés et intervenants du pointage horodaté et de la prise de photos, y compris de leur position lorsqu’elle est enregistrée, consulte son comité social et économique lorsque la loi l’exige, tient son registre des traitements et ne saisit que les données nécessaires.</p>
          <p><strong>Contact.</strong> Pour toute question sur vos données personnelles : {E.contactEmail}.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Article 3 — Résiliation</h2>
          <p>L’Abonnement se résilie à tout moment, avec effet à la fin du mois payé. Pour les offres Essentiel et Accompagné, les frais de fonctionnement font l’objet d’un engagement ferme de 24 mois : en cas de résiliation avant son terme, les mensualités restant à courir jusqu’au 24e mois deviennent exigibles ; au-delà, le contrat se résilie à tout moment. Un client qui revient après une résiliation souscrit aux tarifs en vigueur à cette date, sans remise, palier acquis ni offre de lancement. L’Éditeur peut le résilier de plein droit, après mise en demeure restée sans effet pendant 15 jours, en cas de non-paiement. La résiliation ne dispense pas le Client des sommes dues pour la période écoulée. Les données du Client peuvent être exportées pendant 30 jours après la résiliation, puis supprimées.</p>
        </section>

        <p><Link to="/auth" className="underline">Retour à la connexion</Link></p>
      </main>
    </div>
  );
}
