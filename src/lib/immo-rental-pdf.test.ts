import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { inspectionPdf } from "./immo-rental-pdf";
import type { Row } from "./immo";

const property = {
  id: "p",
  address: "12 rue des Lilas",
  city: "Lyon",
  rooms: 3,
  surface: 48,
  owner_name: "M. Martin",
} as unknown as Row;
const lease = {
  id: "l",
  tenant_name: "Karim Haddad",
  tenant_email: "k@example.org",
} as unknown as Row;

describe("inspectionPdf", () => {
  it("génère un état des lieux d'entrée et de sortie lisibles", async () => {
    for (const kind of ["Entrée", "Sortie"] as const) {
      const bytes = await inspectionPdf({ agency: { name: "Agence Test" }, property, lease, kind });
      expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("inspectionPdf avec relevé pièce par pièce", () => {
  it("intègre les éléments cochés et reste lisible sans photo", async () => {
    const bytes = await inspectionPdf({
      agency: { name: "Agence Test" },
      property,
      lease,
      kind: "Entrée",
      filled: [
        {
          room: "Séjour",
          items: [{ item: "Murs", state: "D", note: "Trace d'humidité près de la fenêtre" }],
          summary: "Pièce en bon état général.",
          photos: [],
        },
      ],
    });
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
  });
});
