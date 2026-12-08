import { useState } from "react";
import { Gem, Lock } from "lucide-react";
import { Panel } from "@/components/app/ui";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { eur, pct } from "@/lib/fmt";

export const SOLDE_BANCAIRE = 49091.19;
const CA_ENCAISSE = 29280; // base de cotisations du trimestre
const TVA_COLLECTEE = 2270.74;
const MATELAS = 10000;

export function computePareFeu({ acre, franchise }: { acre: boolean; franchise: boolean }) {
  const urssafRate = acre ? 0.11 : 0.22;
  const blocs = [
    { label: `Cotisations URSSAF ${acre ? "ACRE " : ""}${pct(urssafRate)}`, v: CA_ENCAISSE * urssafRate },
    { label: "Versement libératoire IR 1,7 %", v: CA_ENCAISSE * 0.017 },
    { label: franchise ? "TVA — franchise Art. 293 B" : "Provision TVA collectée 10 %", v: franchise ? 0 : TVA_COLLECTEE },
    { label: "Provision CFE 1,5 %", v: CA_ENCAISSE * 0.015 },
    { label: "Matelas de sécurité chantier", v: MATELAS },
  ];
  const sanctuaire = blocs.reduce((a, b) => a + b.v, 0);
  return { blocs, sanctuaire, reste: SOLDE_BANCAIRE - sanctuaire, globalRate: urssafRate + 0.017 };
}

export function PareFeuFiscal() {
  const [acre, setAcre] = useState(true);
  const [franchise, setFranchise] = useState(false);
  const { blocs, sanctuaire, reste, globalRate } = computePareFeu({ acre, franchise });
  const pS = sanctuaire / SOLDE_BANCAIRE;
  return (
    <Panel title="Pare-feu fiscal & sanctuarisation" subtitle={`Solde bancaire actuel ${eur(SOLDE_BANCAIRE)}`}
      actions={
        <div className="flex flex-wrap gap-4 text-xs">
          <div className="flex items-center gap-2"><Switch id="acre" checked={acre} onCheckedChange={setAcre} /><Label htmlFor="acre" className="text-xs">Bénéficiaire ACRE (12,7 % vs 23,7 %)</Label></div>
          <div className="flex items-center gap-2"><Switch id="tva" checked={franchise} onCheckedChange={setFranchise} /><Label htmlFor="tva" className="text-xs">{franchise ? "Franchise TVA Art. 293 B" : "Régime réel TVA"}</Label></div>
        </div>
      }>
      <div className="space-y-5 p-4">
        <div>
          <div className="flex h-9 overflow-hidden rounded-md text-[11px] font-semibold text-primary-foreground">
            <div className="flex items-center justify-center bg-destructive/85 transition-all duration-500" style={{ width: `${pS * 100}%` }}>
              <Lock className="mr-1 h-3 w-3" /> {pct(pS, 1)}
            </div>
            <div className="flex items-center justify-center bg-gradient-to-r from-success to-success/70 transition-all duration-500" style={{ width: `${(1 - pS) * 100}%` }}>
              <Gem className="mr-1 h-3 w-3" /> {pct(1 - pS, 1)}
            </div>
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
            <span>Sanctuarisé (fiscal {pct(globalRate, 1)} + provisions + matelas)</span><span>Reste à vivre</span>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-destructive/30 bg-danger-soft p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-destructive"><Lock className="h-3.5 w-3.5" /> Trésorerie sanctuarisée intouchable</div>
            <div className="mt-1 text-2xl font-semibold tabular">{eur(sanctuaire)}</div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {blocs.map((b) => (
                <span key={b.label} className="rounded-full border border-destructive/20 bg-card px-2.5 py-1 text-[11px]">
                  {b.label} · <b className="tabular">{eur(b.v)}</b>
                </span>
              ))}
            </div>
          </div>
          <div className="relative overflow-hidden rounded-lg bg-gradient-to-br from-success to-info p-4 text-primary-foreground shadow-lg">
            <div className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-primary-foreground/15 blur-2xl" />
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"><Gem className="h-4 w-4" /> Reste à vivre réel patron</div>
            <div className="mt-1 text-3xl font-bold tabular">{eur(reste)}</div>
            <p className="mt-2 text-xs opacity-90">Disponible en rémunération nette sans risque fiscal</p>
          </div>
        </div>
      </div>
    </Panel>
  );
}
