import { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PANEL_FORMATS, PANEL_SOURCE_URL, MIN_PANEL_SIDE_CM, checkPanelSize, missingMentions } from '@/lib/permit-sign';
import { downloadBusinessPDF } from '@/lib/documents';
import type { BusinessRow, Company } from '@/types/btp';

/** Vérifie taille et mentions du panneau avant impression. */
export function PanelCheckDialog({ company, project, client, onClose }: { company: Company; project?: BusinessRow | undefined; client?: BusinessRow | undefined; onClose: () => void }) {
  const [fmt, setFmt] = useState('a4'), [w, setW] = useState(80), [h, setH] = useState(120), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const f = PANEL_FORMATS.find(x => x.key === fmt)!;
  const widthCm = fmt === 'custom' ? w : f.widthCm, heightCm = fmt === 'custom' ? h : f.heightCm;
  const size = useMemo(() => checkPanelSize(widthCm, heightCm), [widthCm, heightCm]);
  const beneficiary = client ? `${String(client['first_name'] ?? '')} ${client.name}`.trim() : '';
  const missing = useMemo(() => project ? missingMentions({ name: project.name, notes: project['notes'] }, beneficiary) : [], [project, beneficiary]);
  return <Dialog open={!!project} onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Panneau de chantier — vérification avant impression</DialogTitle></DialogHeader>
      <div className="space-y-3 text-sm">
        <Label htmlFor="panel-format">Format d’impression</Label>
        <select id="panel-format" className="native-select w-full" value={fmt} onChange={e => setFmt(e.target.value)}>{PANEL_FORMATS.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
        {fmt === 'custom' && <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="panel-w">Largeur (cm)</Label><Input id="panel-w" type="number" min="1" value={w} onChange={e => setW(Number(e.target.value))} /></div><div><Label htmlFor="panel-h">Hauteur (cm)</Label><Input id="panel-h" type="number" min="1" value={h} onChange={e => setH(Number(e.target.value))} /></div></div>}
        <p role="status" className={size.ok ? 'rounded border border-success/50 bg-success/10 p-2' : 'rounded border border-warning/60 bg-warning/10 p-2'}>
          {size.ok ? '✔ ' : '⚠ '}{size.message}{!size.ok && ' Ce format convient comme document de travail, pas comme affichage du permis : choisissez A0 ou des dimensions personnalisées d’au moins 80 × 80 cm.'}
        </p>
        {missing.length > 0 ? <div className="rounded border border-warning/60 bg-warning/10 p-2"><p className="font-medium">Mentions du permis à compléter dans la fiche chantier (champ « Permis / intervenants / notes du panneau ») :</p><ul className="ml-5 list-disc">{missing.map(m => <li key={m}>{m}</li>)}</ul><p className="mt-1 text-muted-foreground">Selon le projet, certaines peuvent ne pas s’appliquer (ex. architecte non requis pour un petit projet).</p></div> : <p className="rounded border border-success/50 bg-success/10 p-2">✔ Toutes les mentions principales sont renseignées.</p>}
        <p className="text-xs text-muted-foreground">Règle appliquée : panneau rectangulaire d’au moins {MIN_PANEL_SIDE_CM} cm dans chaque sens, mentions lisibles depuis la voie publique (Code de l’urbanisme, art. A424-15 à A424-19). À confirmer sur <a className="underline" href={PANEL_SOURCE_URL} target="_blank" rel="noreferrer">service-public.gouv.fr</a> ou en mairie avant impression : LENK OS ne valide pas la conformité de votre panneau.</p>
        {err && <p role="alert">{err}</p>}
        <Button disabled={busy || !(widthCm > 0 && heightCm > 0)} onClick={async () => { if (!project) return; setBusy(true); setErr(''); try { await downloadBusinessPDF(company, project, 'Panneau de chantier', client, { widthCm, heightCm }); onClose(); } catch { setErr('Création du PDF impossible.'); } finally { setBusy(false); } }}>{size.ok ? 'Télécharger le PDF au format choisi' : 'Télécharger (document de travail)'}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
