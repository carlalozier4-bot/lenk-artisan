import { describe, expect, it } from "vitest";
import { LETTERS, letterPdf } from "./immo-letters-pdf";

describe("courriers locatifs", () => {
  it("génère un PDF pour chaque modèle", async () => {
    for (const l of LETTERS) {
      const bytes = await letterPdf(l.kind, {
        agency: { name: "Agence Test" },
        property: { id: "p", address: "1 rue de la Paix", owner_name: "M. Martin" },
        lease: { id: "l", tenant_name: "Karim Haddad", rent_hc: 520, charges: 50 },
        due: 270,
      });
      expect(new TextDecoder("latin1").decode(bytes.slice(0, 5))).toBe("%PDF-");
    }
  });
});

import { rentalAlerts } from "./immo-rental";

describe("alertes congé bailleur et assurance", () => {
  it("signale le dernier jour de congé et l'assurance expirée", () => {
    const today = new Date("2026-11-20T08:00:00Z");
    const alerts = rentalAlerts(
      {
        properties: [{ id: "p", address: "1 rue X", furnished: false }],
        leases: [
          {
            id: "l",
            property_id: "p",
            tenant_name: "T",
            status: "En cours",
            end_on: "2027-05-30",
            insurance_until: "2026-11-01",
          },
        ],
      },
      today,
    );
    expect(alerts.some((a) => a.id === "lc-l")).toBe(true);
    expect(alerts.some((a) => a.id === "la-l")).toBe(true);
  });
});
