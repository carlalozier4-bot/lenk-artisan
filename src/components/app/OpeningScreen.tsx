/** Écran neutre unique affiché pendant l'ouverture de l'espace après connexion : évite d'enchaîner plusieurs écrans différents. */
export function OpeningScreen() {
  return <div role="status" className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Ouverture de votre espace…</div>;
}
