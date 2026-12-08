import { describe, expect, it } from "vitest";
import {
  buyerBalance,
  buyerSteps,
  depositorSteps,
  fleetAlerts,
  listingTotals,
} from "@/lib/auto-vip";
import {
  checkMrz,
  crossCheck,
  mrzCheckDigit,
  namesMatch,
  plateShapeOk,
  riskOf,
  vinShapeOk,
} from "@/lib/auto-docs";
import type { AutoRow } from "@/lib/auto";

const row = (o: Record<string, unknown>) => ({ id: "x", ...o }) as AutoRow;
const reached = (s: { done: boolean }[]) => s.filter((x) => x.done).length;

describe("espaces VIP du négoce", () => {
  it("suit les étapes d'un achat jusqu'à la livraison", () => {
    const sale = row({ status: "Bon de commande", deposit: 0 });
    expect(reached(buyerSteps(sale, [], row({ status: "En préparation" })))).toBe(1);
    const paid = row({ status: "Acompte reçu", deposit: 1000 });
    expect(reached(buyerSteps(paid, [], row({ status: "En préparation" })))).toBe(2);
    expect(reached(buyerSteps(paid, [], row({ status: "En stock" })))).toBe(3);
    const cg = [row({ kind: "Changement de titulaire", status: "Validée" })];
    expect(reached(buyerSteps(paid, cg, row({ status: "En stock" })))).toBe(4);
    const done = row({ status: "Payée", deposit: 1000 });
    expect(reached(buyerSteps(done, cg, row({ status: "Vendu" })))).toBe(5);
    expect(reached(buyerSteps(row({ status: "Annulée" }), cg, undefined))).toBe(0);
  });

  it("calcule le reste à payer de l'acquéreur", () => {
    expect(buyerBalance(row({ total_ttc: 15000, deposit: 2000 }))).toBe(13000);
    expect(buyerBalance(row({ vehicle_price: 9000, siv_fee: 30, deposit: 0 }))).toBe(9030);
    expect(buyerBalance(row({ total_ttc: 1000, deposit: 1500 }))).toBe(0);
  });

  it("suit un dépôt-vente sans exposer les acheteurs", () => {
    const dep = row({ status: "En cours" });
    const online = [
      row({ status: "Publiée", views: 120, contacts: 4 }),
      row({ status: "Brouillon", views: 5 }),
    ];
    expect(reached(depositorSteps(dep, [], []))).toBe(1);
    expect(reached(depositorSteps(dep, online, []))).toBe(2);
    expect(reached(depositorSteps(dep, online, [row({ outcome: "Intéressé" })]))).toBe(3);
    expect(
      reached(depositorSteps(row({ status: "Vendu", paid_on: "2026-11-02" }), online, [])),
    ).toBe(5);
    expect(listingTotals(online)).toEqual({ online: 1, views: 125, contacts: 4 });
  });

  it("liste les échéances d'un parc à 60 jours", () => {
    const today = new Date("2026-11-24T12:00:00Z");
    const alerts = fleetAlerts(
      [
        row({ make: "Peugeot", model: "308", plate: "AB-123-CD", next_ct_on: "2026-12-10" }),
        row({ make: "Renault", plate: "EF-456-GH", next_service_on: "2027-06-01" }),
        row({ status: "Restitué", next_ct_on: "2026-11-01" }),
      ],
      today,
    );
    expect(alerts).toEqual([{ vehicle: "Peugeot 308 AB-123-CD", due: ["contrôle technique"] }]);
  });
});

describe("vérification des papiers", () => {
  const td3 = [
    "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<",
    "L898902C36UTO7408122F1204159ZE184226B<<<<<10",
  ];
  const td1 = [
    "I<UTOD231458907<<<<<<<<<<<<<<<",
    "7408122F1204159UTO<<<<<<<<<<<6",
    "ERIKSSON<<ANNA<MARIA<<<<<<<<<<",
  ];

  it("valide les chiffres de contrôle MRZ (spécimens OACI)", () => {
    expect(mrzCheckDigit("L898902C3")).toBe(6);
    expect(checkMrz(td3)).toEqual({ format: "TD3", errors: [] });
    expect(checkMrz(td1)).toEqual({ format: "TD1", errors: [] });
  });

  it("repère une date de naissance modifiée", () => {
    const forged = [td3[0]!, td3[1]!.replace("7408122", "7508122")];
    const r = checkMrz(forged);
    expect(r.errors).toContain("date de naissance");
    expect(r.errors).toContain("contrôle global");
  });

  it("contrôle VIN, plaque et noms", () => {
    expect(vinShapeOk("VF1RFB00X56789012")).toBe(true);
    expect(vinShapeOk("VF1RFB00I56789012")).toBe(false);
    expect(plateShapeOk("AB-123-CD")).toBe(true);
    expect(plateShapeOk("AB-123-OU")).toBe(false);
    expect(namesMatch("Jean DUPONT", "DUPONT Jean-Pierre")).toBe(true);
    expect(namesMatch("Jean Dupont", "Marc Martin")).toBe(false);
  });

  it("croise les documents et la fiche véhicule", () => {
    const f = crossCheck(
      [
        {
          kind: "Carte grise (certificat d'immatriculation)",
          holder_name: "Paul MARTIN",
          vin: "VF1RFB00X56789012",
          plate: "AB-123-CD",
        },
        { kind: "Carte d'identité", holder_name: "Karim BENALI", expiry_date: "2020-01-01" },
        { kind: "Procès-verbal de contrôle technique", mileage: 98000, vin: "VF1RFB00X56789013" },
      ],
      { vehicle: row({ mileage: 72000, vin: "VF1RFB00X56789012" }), today: "2026-11-24" },
    );
    const labels = f.map((x) => x.label);
    expect(labels).toContain("VIN différent(e) selon les documents");
    expect(labels).toContain("Le titulaire de la carte grise n'est pas la personne identifiée");
    expect(labels).toContain("Kilométrage inférieur à celui du contrôle technique");
    expect(labels).toContain("Carte d'identité expirée");
    expect(labels).toContain("Certificat de non-gage absent");
    expect(riskOf(f).risk).toBe("Élevé");
    expect(riskOf([]).risk).toBe("Faible");
  });
});
