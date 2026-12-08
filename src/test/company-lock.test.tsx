import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompanyForm } from "@/components/app/CompanyForm";
import type { Company } from "@/types/btp";

const save = vi.fn(async () => ({}));
const lock = vi.fn(async () => ({ ok: true }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/btp.functions", () => ({ saveCompany: (...a: unknown[]) => (save as (...x: unknown[]) => unknown)(...a), lockCompanyProfile: () => lock() }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => { cleanup(); save.mockClear(); lock.mockClear(); });

const base = { name: "Lenk Test", siret: "12345678901234", email: "a@b.fr", legal_form: "Entreprise individuelle (régime réel)", tax_regime: "ei_reel", tva_regime: "reel", tva_periodicity: "mensuelle", urssaf_rate: 21.2, status_confirmed_at: "2026-11-01T00:00:00Z" } as unknown as Company;
const mount = (c: Company) => render(<QueryClientProvider client={new QueryClient()}><CompanyForm company={c} /></QueryClientProvider>);

describe("verrouillage des informations d'entreprise", () => {
  it("verrouillé : champs en lecture seule, message d'info bien visible, plus de bouton d'enregistrement ni de validation", () => {
    mount({ ...base, profile_locked_at: "2026-11-10T09:00:00Z" } as Company);
    expect(screen.getByRole("status").textContent).toContain("Informations validées définitivement le 10/11/2026");
    expect(screen.getByRole("status").textContent).toContain("contactez le support et fournissez un justificatif");
    expect((screen.getByLabelText("Délai de règlement (jours)") as HTMLInputElement).closest("fieldset")?.disabled).toBe(true);
    expect(screen.queryByText("Enregistrer mes paramètres")).toBeNull();
    expect(screen.queryByText("Valider définitivement")).toBeNull();
  });
  it("non verrouillé : « Enregistrer et verrouiller » demande confirmation, enregistre puis verrouille", async () => {
    mount(base);
    expect(screen.queryByText(/validées définitivement le/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer et verrouiller/ }));
    expect(screen.getByText("Valider définitivement ces informations ?")).toBeTruthy();
    expect(lock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Oui, valider définitivement" }));
    await waitFor(() => expect(lock).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledTimes(1); // les paramètres affichés sont enregistrés avant le verrouillage
  });
  it("annuler la confirmation ne verrouille rien", () => {
    mount(base);
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer et verrouiller/ }));
    fireEvent.click(screen.getByRole("button", { name: "Revenir vérifier" }));
    expect(lock).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
