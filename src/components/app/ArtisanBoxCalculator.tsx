import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, Kpi, KpiGrid, Panel, Status } from "./ui";
import { useArtRefs } from "./ArtisanModule";
import { acol, boxPour, type BoxPourLine } from "@/lib/artisan";
import type { Company } from "@/types/btp";

/** Coulée d'un coffret complet (bougie + fondants moulés) à partir de « Mes bougies & fondants ». */
export function ArtisanBoxCalculator({ company }: { company: Company }) {
  const refs = useArtRefs(company.id, ["art_products", "art_pieces", "art_material_stock"]);
  const products = refs.data?.art_products ?? [];
  const pieces = refs.data?.art_pieces ?? [];
  const stock = refs.data?.art_material_stock ?? [];
  const [productId, setProductId] = useState("tous");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [boxes, setBoxes] = useState(3);
  const [loss, setLoss] = useState(10);
  const boxed = products.filter((p) =>
    pieces.some((x) => x.product_id === p.id && x.on_sale !== false),
  );
  const countOf = (id: string) => counts[id] ?? 3;
  const res = useMemo(() => {
    const sets =
      productId === "tous"
        ? boxed.map((p) => ({ p, n: countOf(p.id) }))
        : boxed.filter((p) => p.id === productId).map((p) => ({ p, n: boxes }));
    const parts = sets.map(({ p, n }) => {
      const r = boxPour(
        pieces.filter((x) => x.product_id === p.id && x.on_sale !== false),
        n,
        loss,
      );
      return {
        ...r,
        lines: r.lines.map((l) => ({
          ...l,
          name:
            productId === "tous" ? `${String(p.name)} · ${l.name.replace(/^.*?:\s*/, "")}` : l.name,
        })),
      };
    });
    const lines = parts.flatMap((x) => x.lines);
    return {
      lines,
      waxG: Math.round(parts.reduce((a, x) => a + x.waxG, 0) * 10) / 10,
      fragranceG: Math.round(parts.reduce((a, x) => a + x.fragranceG, 0) * 10) / 10,
      missing: parts.reduce((a, x) => a + x.missing, 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces, productId, boxes, loss, counts, boxed.length]);
  const available = (id: string | null) => {
    const m = id ? stock.find((x) => x.id === id) : undefined;
    return m ? Number(acol(m, "remaining") ?? 0) : null;
  };
  return (
    <Panel
      title="Coffret complet : bougie et fondants moulés"
      subtitle="Choisissez un coffret : la cire et le parfum à peser pour chaque pièce, d'après le moule et le volume notés dans « Mes bougies & fondants »."
    >
      <div className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="box-product">Coffret</Label>
            <select
              id="box-product"
              className="native-select mt-1 w-full"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="tous">Tous les coffrets (comme le classeur)</option>
              {boxed.map((p) => (
                <option key={p.id} value={p.id}>
                  {String(p.name)}
                </option>
              ))}
            </select>
          </div>
          {productId !== "tous" && (
            <div>
              <Label htmlFor="box-n">Nombre de coffrets</Label>
              <Input
                id="box-n"
                type="number"
                min={1}
                step="1"
                className="mt-1"
                value={boxes}
                onChange={(e) => setBoxes(Number(e.target.value))}
              />
            </div>
          )}
          <div>
            <Label htmlFor="box-loss">Perte (%)</Label>
            <Input
              id="box-loss"
              type="number"
              min={0}
              step="1"
              className="mt-1"
              value={loss}
              onChange={(e) => setLoss(Number(e.target.value))}
            />
          </div>
        </div>
        {productId === "tous" && (
          <div className="grid gap-3 sm:grid-cols-4">
            {boxed.map((p) => (
              <div key={p.id}>
                <Label htmlFor={`box-n-${p.id}`}>{String(p.name)} (coffrets)</Label>
                <Input
                  id={`box-n-${p.id}`}
                  type="number"
                  min={0}
                  step="1"
                  className="mt-1"
                  value={countOf(p.id)}
                  onChange={(e) => setCounts((c) => ({ ...c, [p.id]: Number(e.target.value) }))}
                />
              </div>
            ))}
          </div>
        )}
        <KpiGrid>
          <Kpi label="Cire à peser (total)" value={`${res.waxG} g`} />
          <Kpi label="Parfum à peser (total)" value={`${res.fragranceG} g`} />
          <Kpi
            label="Moules sans volume"
            value={String(res.missing)}
            tone={res.missing ? "warning" : "success"}
          />
        </KpiGrid>
        {res.lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune pièce pour ce coffret : ajoutez-les dans « Mes bougies & fondants ».
          </p>
        ) : (
          <DataTable<BoxPourLine>
            plain
            rows={res.lines}
            cols={[
              { key: "name", label: "Pièce", render: (l) => `${l.kind} ${l.name}` },
              { key: "mold", label: "Moule", render: (l) => l.mold || "—" },
              { key: "count", label: "Nombre", align: "right", render: (l) => String(l.count) },
              {
                key: "vol",
                label: "Volume / poids",
                align: "right",
                render: (l) =>
                  l.volumeMl ? `${l.volumeMl} ml` : <Status tone="warning">à mesurer</Status>,
              },
              {
                key: "wax",
                label: "Cire",
                align: "right",
                render: (l) => (l.volumeMl ? `${l.waxG} g` : "—"),
              },
              {
                key: "frag",
                label: "Parfum",
                align: "right",
                render: (l) => {
                  if (!l.volumeMl) return "—";
                  const a = available(l.material_id);
                  return (
                    <span>
                      {l.fragranceG} g{" "}
                      {l.scent && <span className="text-muted-foreground">({l.scent})</span>}
                      {a !== null && a < l.fragranceG && (
                        <>
                          {" "}
                          <Status tone="danger">stock {a} g</Status>
                        </>
                      )}
                    </span>
                  );
                },
              },
            ]}
          />
        )}
        <p className="text-xs text-muted-foreground">
          Volume d'un moule : remplissez-le d'eau, versez l'eau dans un verre posé sur la balance,
          notez les grammes (1 g d'eau = 1 ml). Cire de soja ≈ 0,9 g par ml.
        </p>
      </div>
    </Panel>
  );
}
