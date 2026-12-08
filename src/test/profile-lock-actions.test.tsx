import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LockedSaveButton } from "@/components/app/ProfileLockActions";

describe("LockedSaveButton", () => {
  it("affiche un bouton verrouillé inactif avec la consigne justificatif", () => {
    render(<LockedSaveButton company={{ name: "ACME", siret: "12345678901234" }} />);
    const b = screen.getByRole("button", { name: /Verrouillé/ });
    expect(b).toBeDisabled();
    expect(screen.getByText(/fournissez un justificatif/i)).toBeInTheDocument();
  });
});
