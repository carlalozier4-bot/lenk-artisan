import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Jeton de prise de vue : délivré par le serveur quand la caméra s'ouvre, valable 10 min, à usage unique (le nonce est enregistré avec la photo). */
const TTL_MS = 10 * 60_000;
const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function issueCaptureToken(userId: string, secret: string, now = Date.now()) {
  const payload = `${userId}.${now}.${randomBytes(12).toString("base64url")}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function readCaptureToken(token: string, userId: string, secret: string, now = Date.now()): { nonce: string } | null {
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [uid, issued, rand, mac] = parts as [string, string, string, string];
  const expected = sign(`${uid}.${issued}.${rand}`, secret);
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (uid !== userId) return null;
  const age = now - Number(issued);
  if (!Number.isFinite(age) || age < 0 || age > TTL_MS) return null;
  return { nonce: `${issued}.${rand}` };
}

/** Image JPEG valide ? (signature de fichier, taille raisonnable). */
export function jpegFromDataUrl(dataUrl: string): Buffer | null {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const buf = Buffer.from(m[1]!, "base64");
  if (buf.length < 2_000 || buf.length > 2_800_000) return null;
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  return buf;
}
