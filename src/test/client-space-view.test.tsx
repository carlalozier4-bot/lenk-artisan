// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ClientSpaceView, type ClientVip } from "../components/app/ClientSpaceView";

const agency = { name: "Agence Test", email: "", phone: "", address: "" };
const base = {
  clientName: "Famille Durand",
  message: "",
  expiresAt: "2027-01-01",
  agency,
  negotiator: "Paul",
  appointments: [],
};

describe("Espace vendeur / bailleur / acquéreur", () => {
  it("affiche l'espace d'un vendeur", () => {
    const data = {
      ...base,
      kind: "vendeur",
      property: {
        ref: "M1",
        label: "Maison · Orléans",
        surface: 80,
        rooms: 4,
        priceFai: 300000,
        dpe: "C",
        mandateType: "Exclusif",
        expiresOn: null,
        active: true,
      },
      steps: [{ label: "Mandat", done: true, current: false }],
      stats: { visits: 2, visitsThisMonth: 1, avgInterest: 4, activeBuyers: 1, offers: 0 },
      feedback: [],
      diagnostics: null,
    } as unknown as ClientVip;
    render(<ClientSpaceView data={data} />);
    expect(screen.getByText(/Famille Durand/)).toBeTruthy();
    expect(screen.getByText(/Retours des visiteurs/)).toBeTruthy();
  });
  it("affiche l'espace d'un acquéreur sans bien rattaché", () => {
    const data = {
      ...base,
      kind: "acquereur",
      property: null,
      steps: [{ label: "Recherche", done: false, current: true }],
      checklist: ["Pièce d'identité"],
      nextAction: "Visite",
      stage: "Recherche",
    } as unknown as ClientVip;
    render(<ClientSpaceView data={data} />);
    expect(screen.getByText(/Pièces à préparer/)).toBeTruthy();
  });
});
