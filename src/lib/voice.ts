import { z } from "zod";

/** Commandes vocales : règles pures (consignes, formats acceptés, nettoyage et contrôle des champs dictés). */
export const VOICE_COMMANDS = {
  client: { label: "Nouveau client", perm: "clients_propose" },
  report: { label: "Véhicule dicté", perm: "site_logs" },
  quote: { label: "Devis dicté", perm: "quotes_propose" },
} as const;
export type VoiceCommand = keyof typeof VOICE_COMMANDS;
export const VOICE_COMMAND_KEYS = ["client", "report", "quote"] as const;

export const MAX_AUDIO_BYTES = 6_000_000;
export const MAX_RECORDING_SECONDS = 120;
export const AUDIO_MIMES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/wav"] as const;

/** Consigne affichée avant chaque commande vocale. */
export const VOICE_NOTICE = [
  "Votre voix est enregistrée le temps de la transcription, puis supprimée : seul le texte est conservé.",
  "Parlez clairement, sans bruit de fond, et épelez les noms, e-mails et numéros importants.",
  "Ne dites que ce qui est utile : pas d’information sensible sur des personnes (santé, opinions…).",
  "Relisez et corrigez le texte avant de valider : rien n’est enregistré sans votre accord, puis une personne habilitée contrôle.",
] as const;

export const clientDraftSchema = z.object({
  name: z.string().trim().min(1, "Nom obligatoire").max(200),
  firstName: z.string().trim().max(200).default(""),
  clientType: z.enum(["particulier", "professionnel", "public"]).default("particulier"),
  phone: z.string().trim().max(40).default(""),
  email: z.string().trim().max(200).default(""),
  address: z.string().trim().max(300).default(""),
  city: z.string().trim().max(120).default(""),
  siret: z.string().trim().max(20).default(""),
  notes: z.string().trim().max(1000).default(""),
});
export type ClientDraft = z.infer<typeof clientDraftSchema>;
export const emptyClientDraft = (): ClientDraft => ({ name: "", firstName: "", clientType: "particulier", phone: "", email: "", address: "", city: "", siret: "", notes: "" });

/** E-mail dicté : « jean point dupont arobase gmail point com » → jean.dupont@gmail.com. */
export function normalizeEmail(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/\s+(arobase|arrobase|at)\s+/g, "@").replace(/\s+(point|dot)\s+/g, ".").replace(/\s+(tiret|moins)\s+/g, "-").replace(/\s+(underscore|tiret du bas)\s+/g, "_");
  return s.replace(/\s+/g, "");
}
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

/** Téléphone : 10 chiffres français regroupés par deux ; sinon laissé tel quel. */
export function normalizePhone(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  let digits = t.replace(/[^\d+]/g, "");
  if (digits.startsWith("+33")) digits = "0" + digits.slice(3);
  else if (digits.startsWith("0033")) digits = "0" + digits.slice(4);
  return /^0\d{9}$/.test(digits) ? digits.replace(/(\d{2})(?=\d)/g, "$1 ").trim() : t;
}
export const isFrenchPhone = (s: string) => /^0\d( \d{2}){4}$/.test(s);

/** SIRET : 14 chiffres ; contrôle de la clé de Luhn (les établissements de La Poste font exception, d'où un simple avertissement). */
export function normalizeSiret(raw: string): string { return raw.replace(/\D/g, ""); }
export function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}
export const isSiret = (s: string) => /^\d{14}$/.test(s) && luhn(s);

export function cleanClientDraft(d: ClientDraft): ClientDraft {
  return { ...d, email: normalizeEmail(d.email), phone: normalizePhone(d.phone), siret: normalizeSiret(d.siret) };
}

/** Points à vérifier avant envoi (avertissements, jamais bloquants : une dictée peut être imparfaite). */
export function clientDraftIssues(d: ClientDraft): string[] {
  const out: string[] = [];
  if (d.email && !isEmail(d.email)) out.push("L’adresse e-mail semble incomplète ou mal comprise.");
  if (d.phone && !isFrenchPhone(d.phone)) out.push("Le numéro de téléphone ne compte pas 10 chiffres : vérifiez-le.");
  if (d.siret && !isSiret(d.siret)) out.push("Le SIRET doit compter 14 chiffres valides : vérifiez-le.");
  if (!d.phone && !d.email) out.push("Aucune coordonnée (téléphone ou e-mail) : le client sera difficile à joindre.");
  return out;
}

export type VoiceStatus = Record<VoiceCommand, { used: number; allowance: number; credits: number }>;
export const remainingFree = (s: { used: number; allowance: number; credits: number }) => Math.max(0, s.allowance - s.used) + s.credits;

/**
 * Packs de commandes vocales (même grille pour « nouveau client », « compte rendu » et « devis »).
 * Prix TTC en centimes (franchise de TVA). Quantités PROVISOIRES : seuls les prix 10 / 50 / 80 € ont été fixés.
 * Une commande coûte à LENK de l'ordre de 0,03 € (transcription + extraction).
 */
export type VoicePackKey = "v20" | "v120" | "v220";
export const VOICE_PACKS: Record<VoicePackKey, { key: VoicePackKey; credits: number; amount: number }> = {
  v20: { key: "v20", credits: 20, amount: 1000 },
  v120: { key: "v120", credits: 120, amount: 5000 },
  v220: { key: "v220", credits: 220, amount: 8000 },
};
export const VOICE_PACK_KEYS = Object.keys(VOICE_PACKS) as VoicePackKey[];
export const MAX_ORDER_LINES = 60;

/** Une ligne du panier : un bénéficiaire (null = réserve commune de l'entreprise), une commande, un pack, une quantité de packs. */
export const voiceCartSchema = z.object({
  userId: z.string().uuid().nullable(),
  command: z.enum(VOICE_COMMAND_KEYS),
  pack: z.enum(["v20", "v120", "v220"]),
  qty: z.number().int().min(1).max(10),
});
export type VoiceCartLine = z.infer<typeof voiceCartSchema>;

/** Montant du panier en centimes, recalculé côté serveur à partir des packs. */
export function cartAmount(lines: VoiceCartLine[]): number {
  return lines.reduce((s, l) => s + VOICE_PACKS[l.pack].amount * l.qty, 0);
}
/** Lignes enregistrées dans la commande : crédits calculés par le serveur, jamais lus du navigateur. */
export function cartItems(lines: VoiceCartLine[]) {
  const merged = new Map<string, { userId: string | null; command: VoiceCommand; credits: number }>();
  for (const l of lines) {
    const k = `${l.userId ?? "-"}|${l.command}`, cur = merged.get(k);
    const credits = VOICE_PACKS[l.pack].credits * l.qty;
    merged.set(k, { userId: l.userId, command: l.command, credits: (cur?.credits ?? 0) + credits });
  }
  return [...merged.values()];
}
/** Quantité de packs par taille, pour les lignes de la facture Stripe. */
export function cartPackCounts(lines: VoiceCartLine[]): { pack: VoicePackKey; qty: number }[] {
  const m = new Map<VoicePackKey, number>();
  for (const l of lines) m.set(l.pack, (m.get(l.pack) ?? 0) + l.qty);
  return VOICE_PACK_KEYS.filter((k) => m.has(k)).map((k) => ({ pack: k, qty: m.get(k) ?? 0 }));
}

/** Devis dicté : brouillon relu par la personne avant envoi au circuit de validation des devis. */
export const quoteLineDraftSchema = z.object({
  name: z.string().trim().max(200),
  unit: z.string().trim().max(12),
  quantity: z.number().min(0).max(1_000_000),
  unitPrice: z.number().min(0).max(1_000_000),
});
export const quoteDraftSchema = z.object({
  clientId: z.string().uuid().nullable(),
  projectId: z.string().uuid().nullable(),
  name: z.string().trim().max(200),
  lines: z.array(quoteLineDraftSchema).max(30),
  notes: z.string().trim().max(1000),
});
export type QuoteDraft = z.infer<typeof quoteDraftSchema>;

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Retrouve un client ou un chantier cité à l'oral. Renvoie un identifiant seulement si la correspondance est unique ; sinon null (la personne choisira). */
export function matchByName(hint: string, items: Array<{ id: string; name: string }>): string | null {
  const h = fold(hint);
  if (h.length < 2) return null;
  const exact = items.filter((i) => fold(i.name) === h);
  if (exact.length === 1) return exact[0]!.id;
  if (exact.length > 1) return null;
  const part = items.filter((i) => { const n = fold(i.name); return n.length >= 3 && (n.includes(h) || h.includes(n)); });
  return part.length === 1 ? part[0]!.id : null;
}

export function cleanQuoteDraft(d: QuoteDraft): QuoteDraft {
  return {
    clientId: d.clientId, projectId: d.projectId, name: d.name.trim(), notes: d.notes.trim(),
    lines: d.lines.map((l) => ({ name: l.name.trim(), unit: l.unit.trim() || "u", quantity: l.quantity, unitPrice: l.unitPrice })).filter((l) => l.name !== "" || l.quantity > 0 || l.unitPrice > 0),
  };
}
/** Points à corriger avant envoi (bloquants) : une ligne sans désignation ou sans quantité n'a pas de sens dans un devis. */
export function quoteDraftIssues(d: QuoteDraft): string[] {
  const out: string[] = [];
  if (!d.clientId) out.push("Choisissez le client.");
  if (!d.name.trim()) out.push("Donnez un intitulé au devis.");
  if (d.lines.length === 0) out.push("Ajoutez au moins une ligne.");
  d.lines.forEach((l, i) => {
    if (!l.name.trim()) out.push(`Ligne ${i + 1} : désignation manquante.`);
    if (!(l.quantity > 0)) out.push(`Ligne ${i + 1} : quantité manquante.`);
  });
  return out;
}
/** Avertissements non bloquants : une ligne à 0 € est possible (prix à compléter par la direction) mais doit être vue. */
export function quoteDraftWarnings(d: QuoteDraft): string[] {
  return d.lines.flatMap((l, i) => (l.name.trim() && l.quantity > 0 && l.unitPrice === 0 ? [`Ligne ${i + 1} (« ${l.name.trim()} ») : prix à 0 € — à compléter.`] : []));
}
export const draftTotal = (d: Pick<QuoteDraft, "lines">) => Math.round(d.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0) * 100) / 100;

/** Quota que le chef d'équipe garde pour lui : 25 % des commandes qu'il a reçues (achetées pour lui), arrondi au supérieur. Le reste peut être donné à son équipe. */
export const LEADER_KEEP_RATIO = 0.25;
export const leaderKeep = (received: number, waiver = 0) => Math.max(0, Math.ceil(Math.max(0, received) * LEADER_KEEP_RATIO) - Math.max(0, waiver));
export const leaderCanGive = (credits: number, received: number, waiver = 0) => Math.max(0, credits - leaderKeep(received, waiver));

/** Rachat automatique : réglages choisis par le dirigeant (jamais déclenché sans son consentement explicite). */
export const autoRechargeSchema = z.object({
  enabled: z.boolean(),
  threshold: z.number().int().min(1).max(100),
  pack: z.enum(["v20", "v120", "v220"]),
  commands: z.array(z.enum(VOICE_COMMAND_KEYS)).min(1).max(3),
  monthlyCapCents: z.number().int().min(1000).max(100000),
  consent: z.boolean(),
});
export type AutoRecharge = z.infer<typeof autoRechargeSchema>;
export const defaultAutoRecharge = (): AutoRecharge => ({ enabled: false, threshold: 3, pack: "v20", commands: ["client", "report", "quote"], monthlyCapCents: 10000, consent: false });

/** Faut-il racheter ? Seuil franchi, commande choisie, plafond mensuel non dépassé par ce rachat. */
export function shouldAutoRecharge(cfg: { enabled: boolean; threshold: number; pack: VoicePackKey; commands: string[]; monthlyCapCents: number }, command: string, balanceAfter: number, spentThisMonthCents: number): boolean {
  return cfg.enabled && cfg.commands.includes(command) && balanceAfter < cfg.threshold && spentThisMonthCents + VOICE_PACKS[cfg.pack].amount <= cfg.monthlyCapCents;
}

/** Recherche dans la liste des bénéficiaires : nom ou poste (« chef d'équipe », « plombier »…), sans accents ni majuscules. */
export function filterBuyers<T extends { name: string; post: string }>(list: T[], query: string): T[] {
  const q = fold(query);
  if (!q) return list;
  return list.filter((b) => fold(`${b.name} ${b.post}`).includes(q));
}

/** Seules les dictées de comptes rendus se redistribuent dans l'équipe ; « nouveau client » et « devis » restent intégralement au chef d'équipe. */
export const SHAREABLE_COMMANDS: readonly VoiceCommand[] = ["report"];
export const isShareable = (c: string): boolean => (SHAREABLE_COMMANDS as readonly string[]).includes(c);

/** Ce que le chef d'équipe peut donner pour cette commande (0 si elle n'est pas redistribuable). */
export const giveableFor = (command: string, credits: number, received: number, waiver = 0) => (isShareable(command) ? leaderCanGive(credits, received, waiver) : 0);

/** Qui a besoin de quelles commandes : un chef d'équipe, les trois ; un salarié ou un sous-traitant, seulement le compte rendu de journée. */
export const allowedCommands = (leader: boolean): VoiceCommand[] => (leader ? ["client", "report", "quote"] : ["report"]);

/** Distribution depuis la réserve de l'entreprise (sans nouveau paiement). */
export const distributeSchema = z.object({ lines: z.array(z.object({ userId: z.string().uuid(), command: z.enum(VOICE_COMMAND_KEYS), qty: z.number().int().min(1).max(1000) })).min(1).max(100) });
export type DistributeLine = z.infer<typeof distributeSchema>["lines"][number];

/** Plafond équitable pour un membre : personne ne reçoit au-delà du niveau commun (total à répartir ÷ nombre de membres, arrondi au supérieur). Ceux qui ont déjà des commandes passent après ceux qui n'en ont plus. */
export function memberCap(room: number, balances: number[], index: number): number {
  const n = balances.length;
  if (n === 0 || room <= 0) return 0;
  const level = Math.ceil((room + balances.reduce((s, b) => s + b, 0)) / n);
  return Math.min(room, Math.max(0, level - (balances[index] ?? 0)));
}
/** Répartition à niveau égal : on donne toujours au membre le moins pourvu, une commande à la fois. */
export function evenShares(room: number, balances: number[]): number[] {
  const out = balances.map(() => 0), cur = [...balances];
  if (balances.length === 0) return out;
  for (let left = Math.max(0, room); left > 0; left--) {
    let low = 0;
    for (let i = 1; i < cur.length; i++) if (cur[i]! < cur[low]!) low = i;
    cur[low] = cur[low]! + 1; out[low] = out[low]! + 1;
  }
  return out;
}
