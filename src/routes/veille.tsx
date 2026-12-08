import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { RegulatoryWatch } from "@/components/app/RegulatoryWatch";

export const Route = createFileRoute("/veille")({
  head: () => pageHead("Veille de l’actualité automobile", "Livre de police, carte grise et SIV, TVA sur marge, contrôle technique et marché du VO : le journal du négoce automobile."),
  component: RegulatoryWatch,
});
