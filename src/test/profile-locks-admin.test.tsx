import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileLocksAdmin } from "@/components/app/ProfileLocksAdmin";

const setLock = vi.fn(async (_a?: unknown) => ({ ok: true }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/admin.functions", () => ({
  listProfileLocks: async () => [
    { id: "11111111-1111-1111-1111-111111111111", name: "Verrouillée SARL", siret: "1", email: "a@x.fr", lockedAt: "2026-11-10T09:00:00Z", senderLockedAt: null },
    { id: "22222222-2222-2222-2222-222222222222", name: "Libre EI", siret: "2", email: "b@x.fr", lockedAt: null, senderLockedAt: null },
  ],
  setProfileLock: (a: unknown) => setLock(a),
}));
afterEach(() => { cleanup(); setLock.mockClear(); vi.restoreAllMocks(); });
const mount = () => render(<QueryClientProvider client={new QueryClient()}><ProfileLocksAdmin /></QueryClientProvider>);

describe("espace gestion : verrouillage des informations", () => {
  it("affiche l'état de chaque entreprise et déverrouille après confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mount();
    expect(await screen.findByText(/Verrouillée le 10\/11\/2026/)).toBeTruthy();
    expect(screen.getAllByText("Modifiable")[0]).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Déverrouiller" }));
    await waitFor(() => expect(setLock).toHaveBeenCalledWith({ data: { companyId: "11111111-1111-1111-1111-111111111111", locked: false, target: "profile" } }));
  });
  it("ne déverrouille pas si le support annule la confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Déverrouiller" }));
    expect(setLock).not.toHaveBeenCalled();
  });
});
