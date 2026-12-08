import { beforeEach, describe, expect, it } from "vitest";
import { clearRecoveryPending, isRecoveryUrl, recoveryPending, setRecoveryPending } from "./recovery-flag";

describe("recovery-flag", () => {
  beforeEach(() => clearRecoveryPending());
  it("reconnaît un lien de récupération (jeton dans le fragment)", () => {
    expect(isRecoveryUrl("#access_token=abc&expires_in=3600&type=recovery", "")).toBe(true);
    expect(isRecoveryUrl("#access_token=abc&type=signup", "")).toBe(false);
    expect(isRecoveryUrl("", "?type=recovery")).toBe(true);
    expect(isRecoveryUrl("", "")).toBe(false);
  });
  it("mémorise puis efface la récupération en cours", () => {
    expect(recoveryPending()).toBe(false);
    setRecoveryPending();
    expect(recoveryPending()).toBe(true);
    clearRecoveryPending();
    expect(recoveryPending()).toBe(false);
  });
});
