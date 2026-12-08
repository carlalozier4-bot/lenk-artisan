/**
 * Lien « mot de passe oublié » : Supabase ouvre une session dès le clic et retire l'adresse du jeton. Si l'événement PASSWORD_RECOVERY est émis
 * avant que l'application ne l'écoute, la personne se retrouve simplement connectée, sans pouvoir choisir de nouveau mot de passe.
 * On lit donc l'adresse tout de suite (avant que le jeton ne soit retiré) et on mémorise « récupération en cours » jusqu'à ce qu'un nouveau
 * mot de passe soit enregistré ou que la session soit fermée.
 */
const KEY = "lenk.recovery";
function store(): Storage | null { try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; } }
export function isRecoveryUrl(hash: string, search: string): boolean {
  return /(^|[#&])type=recovery(&|$)/.test(hash) || /(^|[?&])type=recovery(&|$)/.test(search);
}
export function captureRecoveryFromUrl(): void {
  if (typeof window === "undefined") return;
  if (isRecoveryUrl(window.location.hash, window.location.search)) { try { store()?.setItem(KEY, "1"); } catch { /* sans stockage */ } }
}
export const recoveryPending = (): boolean => { try { return store()?.getItem(KEY) === "1"; } catch { return false; } };
export const setRecoveryPending = (): void => { try { store()?.setItem(KEY, "1"); } catch { /* sans stockage */ } };
export const clearRecoveryPending = (): void => { try { store()?.removeItem(KEY); } catch { /* sans stockage */ } };
captureRecoveryFromUrl();
