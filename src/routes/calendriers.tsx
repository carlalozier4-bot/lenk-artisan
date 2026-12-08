import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Hôtellerie) dans l'espace connecté.
export const Route = createFileRoute("/calendriers")({
  head: () => pageHead("Synchronisation des calendriers", "Airbnb, Booking.com, Abritel, Gîtes de France : calendriers iCal synchronisés, zéro surbooking."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace établissement connecté.</p>,
});
