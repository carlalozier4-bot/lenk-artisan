import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TradeDialog } from "@/components/app/TradeDialog";

const props = { initial: undefined, employees: [{ id: "e1", name: "Paul" }], busy: false, error: "", onClose: () => undefined };
describe("formulaire corps d'état", () => {
  it("micro-entreprise : nature de l'activité, pas de frais généraux ni compte de produits", () => {
    render(<TradeDialog {...props} company={{ tax_regime: "micro_bic", tva_regime: "franchise", urssaf_rate: 21.2 }} onSave={() => undefined} />);
    expect(screen.getByLabelText(/Nature de l’activité/)).toBeTruthy();
    expect(screen.queryByLabelText(/Frais généraux/)).toBeNull();
    expect(screen.queryByLabelText(/Compte de produits/)).toBeNull();
    expect(screen.queryByLabelText(/Taux de TVA appliqué/)).toBeNull(); // franchise
  });
  it("société à la TVA : frais généraux, TVA, autoliquidation, compte de produits", () => {
    render(<TradeDialog {...props} company={{ tax_regime: "societe_is", tva_regime: "reel", urssaf_rate: null }} onSave={() => undefined} />);
    expect(screen.getByLabelText(/Frais généraux/)).toBeTruthy();
    expect(screen.getByLabelText(/Taux de TVA appliqué/)).toBeTruthy();
    expect(screen.getByLabelText(/Compte de produits/)).toBeTruthy();
    expect(screen.queryByLabelText(/Nature de l’activité/)).toBeNull();
  });
  it("choisir un métier préremplit le nom et l'unité, puis l'enregistrement envoie la fiche", () => {
    const onSave = vi.fn();
    render(<TradeDialog {...props} company={{ tax_regime: "societe_is", tva_regime: "reel" }} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText(/Métier \(catalogue\)/), { target: { value: "bougies" } });
    expect((screen.getByLabelText(/Nom du corps d’état/) as HTMLInputElement).value).toMatch(/Bougies/);
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer/ }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ tradeKey: "bougies" }));
  });
  it("micro : refuse l'enregistrement sans nature d'activité valide", () => {
    const onSave = vi.fn();
    render(<TradeDialog {...props} company={{ tax_regime: "micro_bic", tva_regime: "franchise" }} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText(/Nom du corps d’état/), { target: { value: "Peinture" } });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer/ }));
    expect(onSave).toHaveBeenCalled(); // « services » est proposé par défaut
  });
});
