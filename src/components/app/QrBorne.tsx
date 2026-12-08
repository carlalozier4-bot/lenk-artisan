import { useState } from "react";
import { ScanLine } from "lucide-react";
import { Panel, DataTable, Status, Code } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { eur } from "@/lib/fmt";

type P = { arrivee: string; depart: string; nom: string; type: "Extra" | "Sous-traitant"; chantier: string; cout: number };
const INIT: P[] = [
  { arrivee: "07:32", depart: "16:45", nom: "Thomas L. (intérim Adecco)", type: "Extra", chantier: "CHT-2026-01", cout: 248 },
  { arrivee: "07:45", depart: "17:10", nom: "Élec Loire SARL — 2 pers.", type: "Sous-traitant", chantier: "CHT-2026-01", cout: 720 },
  { arrivee: "08:02", depart: "—", nom: "Plomberie Ducrot", type: "Sous-traitant", chantier: "CHT-2026-02", cout: 410 },
];

// Deterministic pseudo-QR pattern
const cells = Array.from({ length: 21 * 21 }, (_, i) => {
  const x = i % 21, y = Math.floor(i / 21);
  const finder = (a: number, b: number) => x >= a && x < a + 7 && y >= b && y < b + 7 && (x === a || x === a + 6 || y === b || y === b + 6 || (x >= a + 2 && x <= a + 4 && y >= b + 2 && y <= b + 4));
  if (finder(0, 0) || finder(14, 0) || finder(0, 14)) return true;
  if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) return false;
  return ((x * 7 + y * 13 + x * y) % 5) < 2;
});

export function QrBorne() {
  const [rows, setRows] = useState(INIT);
  const scan = () => {
    const t = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    setRows((r) => [{ arrivee: t, depart: "—", nom: "Nouvel intervenant (scan)", type: "Extra", chantier: "CHT-2026-03", cout: 220 }, ...r]);
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <Panel title="Borne chantier CHT-2026-01" subtitle="Scanner à l'arrivée et au départ">
        <div className="flex flex-col items-center gap-4 p-5">
          <div className="grid rounded-lg border bg-card p-3" style={{ gridTemplateColumns: "repeat(21, 8px)" }}>
            {cells.map((on, i) => <div key={i} className={on ? "h-2 w-2 bg-foreground" : "h-2 w-2"} />)}
          </div>
          <Button disabled title="Démonstration en lecture seule" className="w-full"><ScanLine /> Scan non actif en démo</Button>
        </div>
      </Panel>
      <Panel title="Registre des pointages en direct" subtitle={`${rows.length} pointages aujourd'hui`}>
        <DataTable<P>
          rows={rows}
          cols={[
            { key: "a", label: "Arrivée", render: (r) => r.arrivee },
            { key: "d", label: "Départ", render: (r) => r.depart },
            { key: "n", label: "Intervenant", render: (r) => <span className="font-medium">{r.nom}</span> },
            { key: "t", label: "Type", render: (r) => <Status tone={r.type === "Extra" ? "brand" : "info"}>{r.type}</Status> },
            { key: "c", label: "Chantier", render: (r) => <Code>{r.chantier}</Code> },
            { key: "co", label: "Coût journalier", align: "right", render: (r) => eur(r.cout) },
          ]}
        />
      </Panel>
    </div>
  );
}
