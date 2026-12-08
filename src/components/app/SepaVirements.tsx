import { Zap } from "lucide-react";
import { toast } from "sonner";
import { Panel, DataTable, Status } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { ENTREPRISE } from "@/data/mock";
import { eur } from "@/lib/fmt";

type B = { nom: string; iban: string; bic: string; h: number; montant: number; statut: "Prêt" | "IBAN à vérifier" };
export const BENEFICIAIRES: B[] = [
  { nom: "Karim Benali", iban: "FR7630006000011234567890189", bic: "AGRIFRPP", h: 25, montant: 312.5, statut: "Prêt" },
  { nom: "Bilal Traoré", iban: "FR7610107001011234567890129", bic: "BREDFRPP", h: 24, montant: 288, statut: "Prêt" },
  { nom: "SARL Éco-Chape", iban: "FR7614707000011234567890143", bic: "CCBPFRPP", h: 17, montant: 246.5, statut: "Prêt" },
  { nom: "Thomas Lefèvre", iban: "FR7620041010051234567890112", bic: "PSSTFRPP", h: 18, montant: 198, statut: "Prêt" },
  { nom: "Yanis Moreau", iban: "FR7630004000031234567890143", bic: "BNPAFRPP", h: 22, montant: 264, statut: "Prêt" },
  { nom: "Plomberie Ducrot", iban: "FR7617515900001234567890155", bic: "CEPAFRPP", h: 20, montant: 305, statut: "Prêt" },
  { nom: "Samir Haddad", iban: "FR7610278370001234567890166", bic: "CMCIFRPP", h: 20, montant: 220, statut: "Prêt" },
  { nom: "Lucas Petit", iban: "FR7612506000011234567890177", bic: "AGRIFRPP", h: 16, montant: 176, statut: "IBAN à vérifier" },
  { nom: "Moussa Diallo", iban: "FR7630066100011234567890188", bic: "CMCIFRPP", h: 19, montant: 232.5, statut: "Prêt" },
  { nom: "Élec Loire SARL", iban: "FR7618206000011234567890199", bic: "AGRIFRPP", h: 25, montant: 410, statut: "Prêt" },
  { nom: "Antoine Girard", iban: "FR7614406000011234567890100", bic: "AGRIFRPP", h: 14, montant: 154, statut: "Prêt" },
  { nom: "Mehdi Amrani", iban: "FR7630003000011234567890111", bic: "SOGEFRPP", h: 16, montant: 200, statut: "Prêt" },
];
const DEBITEUR_IBAN = "FR7630004028370001234567890";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

export function buildPain001(list: B[], date = new Date()) {
  const id = `LENK-${date.toISOString().slice(0, 10).replace(/-/g, "")}-${date.getTime() % 100000}`;
  const total = list.reduce((a, b) => a + b.montant, 0).toFixed(2);
  const tx = list.map((b, i) => `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${id}-${i + 1}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="EUR">${b.montant.toFixed(2)}</InstdAmt></Amt>
        <CdtrAgt><FinInstnId><BIC>${b.bic}</BIC></FinInstnId></CdtrAgt>
        <Cdtr><Nm>${esc(b.nom)}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${b.iban}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>Pointage ${b.h}h - Hub Extras</Ustrd></RmtInf>
      </CdtTrfTxInf>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${id}</MsgId>
      <CreDtTm>${date.toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${list.length}</NbOfTxs>
      <CtrlSum>${total}</CtrlSum>
      <InitgPty><Nm>${esc(ENTREPRISE.nom)}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${id}-PMT</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>${list.length}</NbOfTxs>
      <CtrlSum>${total}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>
      <ReqdExctnDt>${date.toISOString().slice(0, 10)}</ReqdExctnDt>
      <Dbtr><Nm>${esc(ENTREPRISE.nom)}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${DEBITEUR_IBAN}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><BIC>AGRIFRPP</BIC></FinInstnId></DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>
${tx}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
}

export function SepaVirements() {
  const total = BENEFICIAIRES.reduce((a, b) => a + b.montant, 0);
  const download = () => {
    const blob = new Blob([buildPain001(BENEFICIAIRES)], { type: "application/xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `virements-sepa-pain001-${new Date().toISOString().slice(0, 10)}.xml`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Fichier SEPA généré · ${BENEFICIAIRES.length} virements · ${eur(total)}`);
  };
  return (
    <Panel title="Préparation des virements SEPA (ISO 20022)" subtitle={`${BENEFICIAIRES.length} bénéficiaires · Total ${eur(total)}`}
      actions={<Button onClick={download}><Zap /> Générer le fichier XML SEPA (pain.001.001.03) pour BTP Banque / Crédit Agricole</Button>}>
      <DataTable<B>
        rows={BENEFICIAIRES}
        cols={[
          { key: "n", label: "Bénéficiaire", render: (r) => <span className="font-medium">{r.nom}</span> },
          { key: "i", label: "IBAN", render: (r) => <span className="font-mono text-[11px]">{r.iban.replace(/(.{4})/g, "$1 ")}</span> },
          { key: "b", label: "BIC", render: (r) => <span className="font-mono text-[11px]">{r.bic}</span> },
          { key: "h", label: "Heures nettes", align: "right", render: (r) => `${r.h} h` },
          { key: "m", label: "Montant à virer", align: "right", render: (r) => <span className="font-semibold">{eur(r.montant)}</span> },
          { key: "s", label: "Statut", render: (r) => <Status tone={r.statut === "Prêt" ? "success" : "warning"}>{r.statut}</Status> },
        ]}
        foot={<tr><td className="px-3 py-2" colSpan={4}>Total</td><td className="px-3 py-2 text-right tabular">{eur(total)}</td><td /></tr>}
      />
    </Panel>
  );
}
