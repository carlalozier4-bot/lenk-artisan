import { describe, expect, it } from "vitest";
import { passwordError } from "@/components/app/ChangePassword";
describe("changement de mot de passe", () => {
  it("refuse trop court, différent de la confirmation, identique à l'ancien", () => {
    expect(passwordError("ancien-mdp-1", "court", "court")).toMatch(/au moins 10/);
    expect(passwordError("ancien-mdp-1", "nouveau-mdp-22", "autre-mdp-2222")).toMatch(/pas identiques/);
    expect(passwordError("ancien-mdp-1", "ancien-mdp-1", "ancien-mdp-1")).toMatch(/différent/);
    expect(passwordError("ancien-mdp-1", "nouveau-mdp-22", "nouveau-mdp-22")).toBeNull();
  });
});
