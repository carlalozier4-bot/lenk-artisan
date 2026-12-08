import { afterEach, describe, expect, it, vi } from "vitest";
import { vatConsistency, accountPayload, contactPayload, invoicePayload, parseAddress, sendBlockers, type EInvoiceClient, type EInvoiceCompany, type EInvoiceRow } from "@/lib/einvoice";

const company: EInvoiceCompany = { name: "LENK BTP", siret: "123 456 789 00012", tva_number: "FR12 123456789", address: "12 rue des Lilas 75011 Paris", email: "contact@lenk.fr" };
const client: EInvoiceClient = { id: "c1", name: "Duval Bâtiment", siret: "987 654 321 00019", address: "5 avenue Foch", city: "Lyon 69006", email: "compta@duval.fr", client_type: "professionnel" };
const inv: EInvoiceRow = { number: "F-2026-001", name: "Rénovation salle de bain", kind: "Situation", status: "Émise", issue_date: "2026-11-10", due_date: "2026-12-10", total_ht: 1000, vat_amount: 200, total_ttc: 1200, tva_rate: 20 };

describe("facture électronique : préparation", () => {
  it("lit code postal et ville dans une adresse libre ou un champ ville", () => {
    expect(parseAddress("12 rue des Lilas 75011 Paris")).toEqual({ street: "12 rue des Lilas", postalcode: "75011", city: "Paris", province: "75" });
    expect(parseAddress("5 avenue Foch", "69006 Lyon")).toMatchObject({ postalcode: "69006", city: "Lyon", street: "5 avenue Foch" });
    expect(parseAddress("5 avenue Foch", "Lyon").postalcode).toBe("");
    expect(parseAddress("8 rue X, 31000 Toulouse").city).toBe("Toulouse");
  });
  it("avoir : facture marquée avoir, montants positifs, référence à la facture d'origine", () => {
    const p = invoicePayload({ ...inv, kind: "Avoir", total_ht: -1000, vat_amount: -200, total_ttc: -1200, original: { number: "FAC-1", date: "2026-01-01" } }, "42");
    expect(p.invoice).toMatchObject({ type: "IssuedInvoice", is_credit_note: true, invoice_references: [{ number: "FAC-1", date: "2026-01-01" }] });
    expect(p.invoice.invoice_lines_attributes[0]).toMatchObject({ price: 1000 });
  });
  it("particulier : facture simplifiée sans contact professionnel", () => {
    const p = invoicePayload(inv, "", "", { simplifiedFor: "Martin" });
    expect(p.invoice).toMatchObject({ type: "IssuedSimplifiedInvoice", contact: { name: "Martin", country: "fr" } });
    expect(p.invoice).not.toHaveProperty("contact_id");
  });
  it("contrôle la cohérence franchise de TVA / TVA facturée", () => {
    expect(vatConsistency({ tva_regime: "franchise" }, { vat_amount: 200, total_ht: 1000 })).toContain("franchise");
    expect(vatConsistency({ tva_regime: "franchise" }, { vat_amount: 0, total_ht: 1000 })).toBeNull();
    expect(vatConsistency({ tva_regime: "reel" }, { vat_amount: 200, total_ht: 1000 })).toBeNull();
    expect(vatConsistency({ tva_regime: "reel" }, { vat_amount: 0, total_ht: 1000 })).toContain("assujettie");
    expect(sendBlockers({ ...company, tva_regime: "franchise" }, client, inv).join()).toContain("franchise");
  });
  it("bloque brouillon, avoir, particulier, SIRET ou adresse manquants", () => {
    expect(sendBlockers(company, client, inv)).toEqual([]);
    expect(sendBlockers(company, client, { ...inv, status: "Brouillon" })).toHaveLength(1);
    expect(sendBlockers(company, client, { ...inv, kind: "Avoir" }).join()).toContain("facture d'origine");
    expect(sendBlockers(company, client, { ...inv, kind: "Avoir", total_ht: -1000, vat_amount: -200, total_ttc: -1200, original: { number: "FAC-1", date: "2026-01-01" } })).toEqual([]);
    expect(sendBlockers(company, { ...client, client_type: "particulier", siret: "", address: "Décines" }, inv)).toEqual([]);
    expect(sendBlockers(company, { ...client, siret: "123" }, inv).join()).toContain("SIRET du client");
    expect(sendBlockers({ ...company, address: "Paris" }, client, inv).join()).toContain("code postal");
    expect(sendBlockers(company, undefined, inv).join()).toContain("Client introuvable");
  });
  it("construit compte, contact et facture avec les montants exacts de LENK OS", () => {
    expect(accountPayload(company).account).toMatchObject({ cin_scheme: "0002", cin_value: "123456789", postalcode: "75011", province: "75", tin_value: "FR12123456789" });
    expect(contactPayload({ ...client, city: "Lyon", address: "5 avenue Foch 69006" }).contact).toMatchObject({ pin_scheme: "0225", pin_value: "987654321", cin_value: "98765432100019", postalcode: "69006" });
    const p = invoicePayload(inv, "42", "mention");
    expect(p.send_after_import).toBe(true);
    expect(p.invoice).toMatchObject({ number: "F-2026-001", contact_id: 42, date: "2026-11-10", due_date: "2026-12-10", extra_info: "mention" });
    expect(p.invoice.invoice_lines_attributes[0]).toMatchObject({ price: 1000, quantity: 1, taxes_attributes: [{ category: "S", percent: 20 }] });
    expect(invoicePayload({ ...inv, vat_amount: 0, total_ttc: 1000, tva_rate: 0 }, "42").invoice.invoice_lines_attributes[0]!.taxes_attributes[0]).toMatchObject({ category: "E", percent: 0 });
  });
});
describe("client B2Brouter", () => {
  afterEach(() => { vi.unstubAllGlobals(); delete process.env["B2BROUTER_API_KEY"]; });
  it("envoie la clé et la version en en-têtes, lit l'identifiant et l'état", async () => {
    process.env["B2BROUTER_API_KEY"] = "test_abc";
    const f = vi.fn(async () => new Response(JSON.stringify({ invoice: { id: 77, state: "sent" } }), { status: 201 })); vi.stubGlobal("fetch", f);
    const { createInvoice, b2bSandbox } = await import("@/lib/b2brouter.server");
    expect(await createInvoice("9", { x: 1 })).toEqual({ id: "77", state: "sent" }); expect(b2bSandbox()).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.b2brouter.net/accounts/9/invoices");
    expect((init.headers as Record<string, string>)["X-B2B-API-Key"]).toBe("test_abc"); expect((init.headers as Record<string, string>)["X-B2B-API-Version"]).toBeTruthy();
  });
  it("remonte l'erreur lisible de B2Brouter et refuse sans clé", async () => {
    const { createAccount } = await import("@/lib/b2brouter.server");
    await expect(createAccount({})).rejects.toThrow("B2BROUTER_API_KEY");
    process.env["B2BROUTER_API_KEY"] = "test_abc"; vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ errors: { cin_value: ["invalide"] } }), { status: 422 })));
    await expect(createAccount({})).rejects.toThrow(/422.*invalide/);
  });
});

import { companyBlockers } from "@/lib/einvoice";
import { EINVOICE_CONSENT_TEXT, EINVOICE_CONSENT_VERSION, consentHash } from "@/lib/einvoice-consent";
describe("activation et clé", () => {
  it("l'entreprise doit avoir SIRET, code postal et e-mail avant d'activer", () => {
    expect(companyBlockers(company)).toEqual([]);
    expect(companyBlockers({ ...company, siret: "12", address: "Paris", email: " " })).toHaveLength(3);
  });
  it("le texte d'accord a une version et une empreinte stable", async () => {
    expect(EINVOICE_CONSENT_VERSION).toMatch(/^\d{4}-\d{2}-v\d+$/); expect(EINVOICE_CONSENT_TEXT).toContain("mandat");
    expect(await consentHash()).toBe(await consentHash()); expect(await consentHash()).toMatch(/^[0-9a-f]{64}$/);
  });
  it("une clé collée avec espaces, retour à la ligne ou guillemets est nettoyée ; un 401 est expliqué sans révéler la clé", async () => {
    process.env["B2BROUTER_API_KEY"] = ' "test_abcdef123"\n';
    const f = vi.fn(async () => new Response(JSON.stringify({ code: "invalid_api_key" }), { status: 401 })); vi.stubGlobal("fetch", f);
    const { createAccount } = await import("@/lib/b2brouter.server");
    await expect(createAccount({})).rejects.toThrow(/refusé la clé.*test_.*api\.b2brouter\.net, api-staging\.b2brouter\.net/);
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>)["X-B2B-API-Key"]).toBe("test_abcdef123");
    vi.unstubAllGlobals(); delete process.env["B2BROUTER_API_KEY"];
  });
});

describe("adresse du serveur B2Brouter", () => {
  it("une clé test_ refusée en production est retentée sur staging, et le succès est utilisé", async () => {
    process.env["B2BROUTER_API_KEY"] = "test_abc";
    const f = vi.fn(async (url: string) => url.startsWith("https://api-staging") ? new Response(JSON.stringify({ account: { id: 5 } }), { status: 201 }) : new Response("{}", { status: 401 })); vi.stubGlobal("fetch", f);
    const { createAccount } = await import("@/lib/b2brouter.server");
    expect(await createAccount({})).toBe("5"); expect(f.mock.calls.map((c) => (c as unknown as [string])[0].split("/")[2])).toEqual(["api.b2brouter.net", "api-staging.b2brouter.net"]);
    vi.unstubAllGlobals(); delete process.env["B2BROUTER_API_KEY"];
  });
});

import { dgfipPayload, parisDay } from "@/lib/einvoice";
describe("activation DGFiP", () => {
  it("début demain (heure de Paris) et champs attendus", () => {
    const now = new Date("2026-11-18T22:30:00Z"); // 23h30 à Paris : demain = 20/11 à Paris
    expect(parisDay(0, now)).toBe("2026-11-18");
    expect(parisDay(1, now)).toBe("2026-11-19");
    expect(dgfipPayload({ enterpriseSize: "micro", nafCode: "43", typeOperation: "mixed", email: "a@b.fr" }, now)).toEqual({ tax_report_setting: { code: "dgfip", enabled: true, start_date: "2026-11-19", type_operation: "mixed", email: "a@b.fr", enterprise_size: "micro", naf_code: "43" } });
  });
});
