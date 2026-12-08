import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Landmark } from "lucide-react";
import {
  bankConnectStatus,
  disconnectBank,
  startBankConnect,
  syncBankNow,
} from "@/lib/bank-connect.functions";
import { Button } from "@/components/ui/button";
import { fdate } from "@/lib/fmt";
import { Panel } from "./ui";

const BACK: Record<string, string> = {
  ok: "Banque connectée : vos mouvements ont été importés.",
  refusee: "Connexion annulée ou refusée : rien n'a été importé.",
  expiree: "Le lien de connexion a expiré. Relancez la connexion.",
  erreur: "La banque est connectée mais l'import a échoué. Cliquez sur « Actualiser ».",
};

/** Connexion bancaire automatique : les mouvements arrivent seuls dans le journal bancaire, le rapprochement fait le reste. */
export function BankConnectPanel({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const status = useServerFn(bankConnectStatus),
    start = useServerFn(startBankConnect),
    sync = useServerFn(syncBankNow),
    off = useServerFn(disconnectBank);
  const q = useQuery({
    queryKey: ["bank-connect", companyId],
    queryFn: () => status({ data: { companyId } }),
  });
  const back =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("banque");
  const [busy, setBusy] = useState(""),
    [msg, setMsg] = useState(back ? (BACK[back] ?? "") : ""),
    [err, setErr] = useState("");
  const d = q.data;
  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setErr("");
    setMsg("");
    try {
      setMsg(await fn());
      await qc.invalidateQueries({ predicate: (x) => x.queryKey.includes(companyId) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Opération impossible");
    } finally {
      setBusy("");
    }
  }
  if (!d) return null;
  return (
    <Panel
      title="Connexion bancaire automatique"
      subtitle={
        d.connected
          ? `Banque connectée · dernière actualisation ${d.lastSync ? fdate(d.lastSync) : "—"}`
          : "Vos mouvements arrivent seuls, sans fichier à importer"
      }
      className="mb-6"
    >
      <div className="space-y-3 p-4 text-sm">
        {!d.configured ? (
          <p className="text-muted-foreground">
            La connexion bancaire n'est pas encore activée sur ce logiciel. Vous pouvez en attendant
            importer le relevé de votre banque dans le journal bancaire ci-dessous.
          </p>
        ) : (
          <>
            <p className="text-muted-foreground">
              Connexion sécurisée par un prestataire agréé (norme DSP2) : LENK OS ne voit jamais vos
              identifiants bancaires et ne peut que lire vos mouvements, jamais en émettre.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!!busy}
                onClick={() =>
                  void run("go", async () => {
                    const r = await start({ data: { companyId } });
                    window.location.assign(r.url);
                    return "Redirection vers votre banque…";
                  })
                }
              >
                <Landmark /> {d.connected ? "Ajouter une autre banque" : "Connecter ma banque"}
              </Button>
              {d.connected && (
                <Button
                  variant="outline"
                  disabled={!!busy}
                  onClick={() =>
                    void run("sync", async () => {
                      const r = await sync({ data: { companyId } });
                      return `${r.added} nouveau${r.added > 1 ? "x" : ""} mouvement${r.added > 1 ? "s" : ""} importé${r.added > 1 ? "s" : ""}.`;
                    })
                  }
                >
                  {busy === "sync" ? "Actualisation…" : "Actualiser"}
                </Button>
              )}
              {d.connected && (
                <Button
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() =>
                    window.confirm(
                      "Déconnecter la banque ? Les mouvements déjà importés restent dans le journal.",
                    ) &&
                    void run("off", async () => {
                      await off({ data: { companyId } });
                      return "Banque déconnectée.";
                    })
                  }
                >
                  Déconnecter
                </Button>
              )}
            </div>
            {d.error && (
              <p role="alert" className="text-destructive">
                Dernier import en erreur : réessayez avec « Actualiser ».
              </p>
            )}
          </>
        )}
        {msg && (
          <p role="status" className="text-primary">
            {msg}
          </p>
        )}
        {err && (
          <p role="alert" className="text-destructive">
            {err}
          </p>
        )}
      </div>
    </Panel>
  );
}
