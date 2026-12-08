import { describe, expect, it } from "vitest";
import { issueCaptureToken, jpegFromDataUrl, readCaptureToken } from "@/lib/photo-token";

const SECRET = "test-secret";
describe("jeton de prise de vue", () => {
  it("accepte un jeton frais du bon utilisateur", () => {
    const t = issueCaptureToken("u1", SECRET, 1_000);
    expect(readCaptureToken(t, "u1", SECRET, 2_000)).not.toBeNull();
  });
  it("refuse un autre utilisateur, un jeton expiré, falsifié ou venant du futur", () => {
    const t = issueCaptureToken("u1", SECRET, 1_000);
    expect(readCaptureToken(t, "u2", SECRET, 2_000)).toBeNull();
    expect(readCaptureToken(t, "u1", SECRET, 1_000 + 11 * 60_000)).toBeNull();
    expect(readCaptureToken(t, "u1", "autre", 2_000)).toBeNull();
    expect(readCaptureToken(t.slice(0, -2) + "xx", "u1", SECRET, 2_000)).toBeNull();
    expect(readCaptureToken(t, "u1", SECRET, 500)).toBeNull();
    expect(readCaptureToken("n'importe quoi", "u1", SECRET)).toBeNull();
  });
  it("deux jetons n'ont jamais le même nonce", () => {
    const a = readCaptureToken(issueCaptureToken("u1", SECRET, 1_000), "u1", SECRET, 1_500)!.nonce;
    const b = readCaptureToken(issueCaptureToken("u1", SECRET, 1_000), "u1", SECRET, 1_500)!.nonce;
    expect(a).not.toBe(b);
  });
});
describe("image JPEG", () => {
  const jpeg = (n: number) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n)]).toString("base64")}`;
  it("accepte un vrai JPEG de taille raisonnable", () => expect(jpegFromDataUrl(jpeg(5_000))).not.toBeNull());
  it("refuse PNG, texte déguisé, trop petit ou trop gros", () => {
    expect(jpegFromDataUrl(`data:image/png;base64,${Buffer.alloc(5000).toString("base64")}`)).toBeNull();
    expect(jpegFromDataUrl(`data:image/jpeg;base64,${Buffer.alloc(5000, 65).toString("base64")}`)).toBeNull();
    expect(jpegFromDataUrl(jpeg(100))).toBeNull();
    expect(jpegFromDataUrl(jpeg(3_000_000))).toBeNull();
  });
});
