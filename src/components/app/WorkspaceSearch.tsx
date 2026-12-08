import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listBusiness } from "@/lib/btp.functions";
import { listAuto } from "@/lib/auto.functions";
import { acell, type AutoTable } from "@/lib/auto";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Company } from "@/types/btp";

type Url = "/clients" | "/factures" | "/livre-police" | "/tiers" | "/ventes";
type Hit = { id: string; text: string; label: string; url: Url };
/** Recherche globale du négoce : véhicules (immatriculation, VIN), tiers, ventes, clients et factures. */
const HOTEL: { table: AutoTable; url: Url; label: string; fields: string[] }[] = [
  {
    table: "auto_vehicles",
    url: "/livre-police",
    label: "Véhicule",
    fields: ["ref", "plate", "make", "model", "vin", "supplier_identity"],
  },
  {
    table: "auto_parties",
    url: "/tiers",
    label: "Tiers",
    fields: ["name", "email", "phone", "city"],
  },
  { table: "auto_sales", url: "/ventes", label: "Vente", fields: ["ref", "buyer_name", "notes"] },
];
const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function WorkspaceSearch({ company }: { company: Company }) {
  const business = useServerFn(listBusiness),
    hotel = useServerFn(listAuto);
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["workspace-search", company.id],
    enabled: search.trim().length >= 2,
    queryFn: async () => {
      const [clients, invoices, ...rest] = await Promise.all([
        business({ data: { companyId: company.id, table: "clients" } }),
        business({ data: { companyId: company.id, table: "invoices" } }),
        ...HOTEL.map((t) => hotel({ data: { table: t.table, companyId: company.id } })),
      ]);
      const hits: (Hit & { hay: string })[] = [
        ...clients.map((r) => ({
          id: `c-${r.id}`,
          text: r.name,
          label: "Client",
          url: "/clients" as const,
          hay: norm([r.name, r["email"], r["phone"], r["address"]].join(" ")),
        })),
        ...invoices.map((r) => ({
          id: `f-${r.id}`,
          text: r.name,
          label: "Facture",
          url: "/factures" as const,
          hay: norm([r.name, r["number"], r["client_name"]].join(" ")),
        })),
        ...HOTEL.flatMap((t, i) =>
          (rest[i] ?? []).map((r) => ({
            id: `${t.table}-${r.id}`,
            text:
              t.fields
                .slice(0, 2)
                .map((f) => String(acell(r, f) ?? ""))
                .filter(Boolean)
                .join(" · ") || t.label,
            label: t.label,
            url: t.url,
            hay: norm(t.fields.map((f) => String(acell(r, f) ?? "")).join(" ")),
          })),
        ),
      ];
      return hits;
    },
  });
  const q = norm(search.trim());
  const found = (query.data ?? []).filter((h) => h.hay.includes(q)).slice(0, 12);
  return (
    <div className="relative mb-5 max-w-xl">
      <Input
        aria-label="Recherche globale"
        placeholder="Rechercher une immatriculation, un VIN, un client, une facture…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {search.trim().length >= 2 && (
        <div className="mt-2 divide-y rounded-md border bg-popover p-2 shadow-card">
          {query.isPending ? (
            <p role="status" className="p-2">
              Recherche…
            </p>
          ) : query.error ? (
            <p role="alert" className="p-2">
              Recherche indisponible selon vos droits.
            </p>
          ) : found.length === 0 ? (
            <p className="p-2 text-sm">Aucun résultat.</p>
          ) : (
            found.map((h) => (
              <Button
                asChild
                key={h.id}
                variant="ghost"
                className="flex h-auto w-full justify-between gap-4 py-2"
              >
                <Link to={h.url}>
                  <span className="truncate">{h.text}</span>
                  <span className="text-xs text-muted-foreground">{h.label}</span>
                </Link>
              </Button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
