/** Récapitulatif quotidien des nouvelles photos de chantier envoyé au client (un e-mail par jour, jamais un par photo). */
export type DigestProject = { name: string; photos: number };

export function buildPhotoDigest(company: string, clientName: string, projects: DigestProject[], link = ""): { subject: string; text: string } | null {
  const list = projects.filter((p) => p.photos > 0);
  if (list.length === 0) return null;
  const total = list.reduce((s, p) => s + p.photos, 0);
  const lines = list.map((p) => `- ${p.name} : ${p.photos} nouvelle${p.photos > 1 ? "s" : ""} photo${p.photos > 1 ? "s" : ""}`);
  return {
    subject: `${company} : ${total} nouvelle${total > 1 ? "s" : ""} photo${total > 1 ? "s" : ""} de votre chantier`,
    text: [`Bonjour ${clientName},`.replace(/ ,/, ","), "", "De nouvelles photos de l'avancement de vos travaux sont disponibles dans votre espace client :", "", ...lines, "", link ? `Voir mes photos : ${link}` : "Pour les consulter, connectez-vous à votre espace client.", "", `${company}`].join("\n"),
  };
}
