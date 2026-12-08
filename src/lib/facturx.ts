import { AFRelationship, PDFDocument, PDFName } from "pdf-lib";
import { digits, parseAddress, type EInvoiceClient, type EInvoiceCompany } from "./einvoice";

/** Facture Factur-X (PDF + XML CII, profil EN 16931) fabriquée par LENK OS. Non certifiée : à passer dans un validateur officiel (FNFE-MPE, veraPDF). */
export type FxLine = { name: string; unit?: string; quantity: number; unitPrice: number; progress?: number; previousProgress?: number; vatRate: number };
export type FxInvoice = { number: string; name: string; issue_date: string; due_date: string; total_ht: number; vat_amount: number; total_ttc: number; payable_ttc?: number | null; tax_mention?: string; lines: FxLine[]; order_reference?: string };
type Party = { name: string; siret: string; address: string; city?: string; email?: string; tva?: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const x = (s: unknown) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const d8 = (iso: string) => iso.replace(/-/g, "").slice(0, 8);
const n2 = (n: number) => r2(n).toFixed(2);
const UNITS: Record<string, string> = { "m²": "MTK", m2: "MTK", m: "MTR", ml: "MTR", "m³": "MTQ", m3: "MTQ", h: "HUR", heure: "HUR", heures: "HUR", j: "DAY", jour: "DAY", jours: "DAY", kg: "KGM", t: "TNE", l: "LTR" };
export const unitCode = (u?: string) => UNITS[(u ?? "").trim().toLowerCase()] ?? "C62";

type Item = { name: string; qty: number; unit: string; price: number; net: number; rate: number };
/** Lignes de la facture XML. Si leur somme ne retombe pas sur les totaux enregistrés, une ligne récapitulative reprend exactement ces totaux. */
export function fxItems(inv: FxInvoice): { items: Item[]; summary: boolean } {
  const items: Item[] = inv.lines.map(l => {
    const part = Math.max(0, (l.progress ?? 100) - (l.previousProgress ?? 0)) / 100, full = part === 1;
    const net = r2(l.quantity * l.unitPrice * part);
    return { name: full ? l.name : `${l.name} (avancement ${Math.round(part * 100)} %)`, qty: full ? l.quantity : 1, unit: full ? unitCode(l.unit) : "C62", price: full ? l.unitPrice : net, net, rate: l.vatRate };
  });
  const sumNet = r2(items.reduce((s, i) => s + i.net, 0)), sumVat = r2(groupVat(items).reduce((s, g) => s + g.vat, 0));
  if (items.length && Math.abs(sumNet - inv.total_ht) <= 0.02 && Math.abs(sumVat - inv.vat_amount) <= 0.02) return { items, summary: false };
  const rate = inv.total_ht > 0 ? r2((inv.vat_amount / inv.total_ht) * 100) : 0;
  return { items: [{ name: inv.name || `Facture ${inv.number}`, qty: 1, unit: "C62", price: r2(inv.total_ht), net: r2(inv.total_ht), rate }], summary: true };
}
const groupVat = (items: Item[]) => [...new Set(items.map(i => i.rate))].sort((a, b) => b - a).map(rate => { const basis = r2(items.filter(i => i.rate === rate).reduce((s, i) => s + i.net, 0)); return { rate, basis, vat: r2(basis * rate / 100) }; });

const party = (tag: string, p: Party, seller: boolean) => { const a = parseAddress(p.address, p.city ?? ""), siret = digits(p.siret); return `<ram:${tag}><ram:Name>${x(p.name)}</ram:Name>${siret ? `<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${siret}</ram:ID></ram:SpecifiedLegalOrganization>` : ""}<ram:PostalTradeAddress>${a.postalcode ? `<ram:PostcodeCode>${a.postalcode}</ram:PostcodeCode>` : ""}<ram:LineOne>${x(a.street || p.address)}</ram:LineOne>${a.city ? `<ram:CityName>${x(a.city)}</ram:CityName>` : ""}<ram:CountryID>FR</ram:CountryID></ram:PostalTradeAddress>${p.email ? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${x(p.email)}</ram:URIID></ram:URIUniversalCommunication>` : ""}${seller && p.tva ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${x(p.tva.replace(/\s/g, ""))}</ram:ID></ram:SpecifiedTaxRegistration>` : ""}</ram:${tag}>`; };

/** XML CII au profil EN 16931 (type 380 : facture). */
export function buildCiiXml(company: EInvoiceCompany, client: EInvoiceClient, inv: FxInvoice) {
  const { items, summary } = fxItems(inv), vat = groupVat(items), taxTotal = r2(vat.reduce((s, g) => s + g.vat, 0)), ht = r2(items.reduce((s, i) => s + i.net, 0)), grand = r2(ht + taxTotal);
  const prepaid = inv.payable_ttc != null && inv.payable_ttc < grand - 0.005 ? r2(grand - inv.payable_ttc) : 0;
  const cat = (rate: number) => rate > 0 ? "S" : "E";
  const exemption = (rate: number) => rate > 0 ? "" : `<ram:ExemptionReason>${x(inv.tax_mention || "TVA non applicable")}</ram:ExemptionReason>`;
  const lines = items.map((i, k) => `<ram:IncludedSupplyChainTradeLineItem><ram:AssociatedDocumentLineDocument><ram:LineID>${k + 1}</ram:LineID></ram:AssociatedDocumentLineDocument><ram:SpecifiedTradeProduct><ram:Name>${x(i.name)}</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${n2(i.price)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement><ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${i.unit}">${i.qty}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${cat(i.rate)}</ram:CategoryCode><ram:RateApplicablePercent>${n2(i.rate)}</ram:RateApplicablePercent></ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${n2(i.net)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:xs="http://www.w3.org/2001/XMLSchema"><rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext><rsm:ExchangedDocument><ram:ID>${x(inv.number)}</ram:ID><ram:TypeCode>380</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">${d8(inv.issue_date)}</udt:DateTimeString></ram:IssueDateTime>${inv.tax_mention ? `<ram:IncludedNote><ram:Content>${x(inv.tax_mention)}</ram:Content></ram:IncludedNote>` : ""}</rsm:ExchangedDocument><rsm:SupplyChainTradeTransaction>${lines}<ram:ApplicableHeaderTradeAgreement>${party("SellerTradeParty", { name: company.name, siret: company.siret, address: company.address, email: company.email, ...(company.tva_number ? { tva: company.tva_number } : {}) }, true)}${party("BuyerTradeParty", { name: client.name, siret: client.siret, address: client.address, city: client.city, email: client.email }, false)}${inv.order_reference ? `<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>${x(inv.order_reference)}</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>` : ""}</ram:ApplicableHeaderTradeAgreement><ram:ApplicableHeaderTradeDelivery/><ram:ApplicableHeaderTradeSettlement><ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>${vat.map(g => `<ram:ApplicableTradeTax><ram:CalculatedAmount>${n2(g.vat)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode>${exemption(g.rate)}<ram:BasisAmount>${n2(g.basis)}</ram:BasisAmount><ram:CategoryCode>${cat(g.rate)}</ram:CategoryCode><ram:RateApplicablePercent>${n2(g.rate)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`).join("")}<ram:SpecifiedTradePaymentTerms><ram:DueDateDateTime><udt:DateTimeString format="102">${d8(inv.due_date)}</udt:DateTimeString></ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms><ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${n2(ht)}</ram:LineTotalAmount><ram:TaxBasisTotalAmount>${n2(ht)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${n2(taxTotal)}</ram:TaxTotalAmount><ram:GrandTotalAmount>${n2(grand)}</ram:GrandTotalAmount>${prepaid ? `<ram:TotalPrepaidAmount>${n2(prepaid)}</ram:TotalPrepaidAmount>` : ""}<ram:DuePayableAmount>${n2(grand - prepaid)}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation></ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>`;
  return { xml, summary };
}

/** Avertissements propres au XML (hors données déjà contrôlées par le pré-contrôle). */
export function fxWarnings(company: EInvoiceCompany, inv: FxInvoice, summary: boolean) {
  const w: string[] = [];
  if (!company.tva_number && inv.vat_amount > 0) w.push("N° de TVA intracommunautaire de l'entreprise absent : la norme EN 16931 l'exige pour une facture avec TVA.");
  if (summary) w.push("Le détail des lignes ne retombe pas sur les totaux enregistrés : le XML contient une ligne récapitulative.");
  return w;
}

const xmp = (title: string, created: string) => `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${x(title)}</rdf:li></rdf:Alt></dc:title></rdf:Description><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>LENK OS</xmp:CreatorTool><xmp:CreateDate>${created}</xmp:CreateDate></rdf:Description><rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"><fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>factur-x.xml</fx:DocumentFileName><fx:Version>1.0</fx:Version><fx:ConformanceLevel>EN 16931</fx:ConformanceLevel></rdf:Description><rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#"><pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema><pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix><pdfaSchema:property><rdf:Seq>${[["DocumentFileName", "name of the embedded XML invoice file"], ["DocumentType", "INVOICE"], ["Version", "The actual version of the Factur-X XML schema"], ["ConformanceLevel", "The conformance level of the embedded Factur-X data"]].map(([n, d]) => `<rdf:li rdf:parseType="Resource"><pdfaProperty:name>${n}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${d}</pdfaProperty:description></rdf:li>`).join("")}</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/** Insère le XML dans le PDF de la facture (pièce jointe « factur-x.xml », relation Data) et pose les métadonnées XMP Factur-X. */
export async function embedFacturx(pdfBytes: Uint8Array, xml: string, title: string, now = new Date()) {
  const bytes = (t: string) => Uint8Array.from(new TextEncoder().encode(t)), pdf = await PDFDocument.load(pdfBytes);
  await pdf.attach(bytes(xml), "factur-x.xml", { mimeType: "text/xml", description: "Facture Factur-X (EN 16931)", creationDate: now, modificationDate: now, afRelationship: AFRelationship.Data });
  const meta = pdf.context.stream(bytes(xmp(title, now.toISOString())), { Type: "Metadata", Subtype: "XML" });
  pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(meta));
  pdf.setTitle(title); pdf.setProducer("LENK OS"); pdf.setCreator("LENK OS");
  return pdf.save({ useObjectStreams: false });
}
