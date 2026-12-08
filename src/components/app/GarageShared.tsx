import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveAuto } from "@/lib/auto.functions";
import { MAKES, type AutoRow } from "@/lib/auto";
import type { AutoRefs } from "./AutoModule";

export const selectCls = "h-9 w-full rounded-md border bg-background px-2 text-sm";
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");
export const carLabel = (v: AutoRow | undefined) =>
  v ? [v.make, v.model, v.plate].filter(Boolean).join(" ") : "";

/**
 * Choix du client et de son véhicule, avec création rapide (client de l'atelier, véhicule client)
 * sans quitter le rendez-vous ou le devis.
 */
export function ClientVehiclePicker({
  companyId,
  refs,
  clientId,
  vehicleId,
  onChange,
  disabled,
}: {
  companyId: string;
  refs: AutoRefs | undefined;
  clientId: string;
  vehicleId: string;
  onChange: (clientId: string, vehicleId: string) => void;
  disabled?: boolean;
}) {
  const save = useServerFn(saveAuto),
    qc = useQueryClient();
  const [newClient, setNewClient] = useState(false),
    [newCar, setNewCar] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const [c, setC] = useState({ name: "", phone: "", email: "" }),
    [v, setV] = useState({ plate: "", make: "", model: "", mileage: "" });
  const parties = (refs?.auto_parties ?? []).filter(
    (p) => p.relation === "Client atelier" || p.id === clientId,
  );
  const others = (refs?.auto_parties ?? []).filter(
    (p) => p.relation !== "Client atelier" && p.id !== clientId,
  );
  const cars = (refs?.auto_customer_vehicles ?? []).filter(
    (x) => !clientId || x.client_id === clientId,
  );

  async function createClient() {
    setBusy(true);
    setMsg("");
    try {
      const row = await save({
        data: {
          table: "auto_parties",
          companyId,
          values: { ...c, relation: "Client atelier", legal_status: "Particulier" },
        },
      });
      await qc.invalidateQueries({ queryKey: ["auto-refs", companyId] });
      await qc.invalidateQueries({ queryKey: ["auto", companyId, "auto_parties"] });
      setNewClient(false);
      setC({ name: "", phone: "", email: "" });
      onChange(row.id, "");
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function createCar() {
    if (!clientId) {
      setMsg("Choisissez d'abord le client.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const row = await save({
        data: {
          table: "auto_customer_vehicles",
          companyId,
          values: { ...v, client_id: clientId },
        },
      });
      await qc.invalidateQueries({ queryKey: ["auto-refs", companyId] });
      await qc.invalidateQueries({ queryKey: ["auto", companyId, "auto_customer_vehicles"] });
      setNewCar(false);
      setV({ plate: "", make: "", model: "", mileage: "" });
      onChange(clientId, row.id);
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="gp-client">Client</Label>
        <div className="flex gap-2">
          <select
            id="gp-client"
            className={selectCls}
            value={clientId}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value, "")}
          >
            <option value="">— Choisir —</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {String(p.name)}
              </option>
            ))}
            {others.length > 0 && (
              <optgroup label="Autres tiers">
                {others.map((p) => (
                  <option key={p.id} value={p.id}>
                    {String(p.name)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          {!disabled && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Nouveau client"
              onClick={() => setNewClient((x) => !x)}
            >
              <Plus />
            </Button>
          )}
        </div>
        {newClient && (
          <div className="space-y-2 rounded-md border p-2">
            <Input
              placeholder="Nom et prénom"
              value={c.name}
              onChange={(e) => setC({ ...c, name: e.target.value })}
            />
            <Input
              placeholder="Téléphone"
              value={c.phone}
              onChange={(e) => setC({ ...c, phone: e.target.value })}
            />
            <Input
              placeholder="E-mail (confirmations et rappels)"
              type="email"
              value={c.email}
              onChange={(e) => setC({ ...c, email: e.target.value })}
            />
            <Button
              type="button"
              size="sm"
              disabled={busy || !c.name.trim()}
              onClick={() => void createClient()}
            >
              Créer le client
            </Button>
          </div>
        )}
      </div>
      <div className="space-y-1">
        <Label htmlFor="gp-car">Véhicule</Label>
        <div className="flex gap-2">
          <select
            id="gp-car"
            className={selectCls}
            value={vehicleId}
            disabled={disabled}
            onChange={(e) => onChange(clientId, e.target.value)}
          >
            <option value="">— Choisir —</option>
            {cars.map((x) => (
              <option key={x.id} value={x.id}>
                {carLabel(x)}
              </option>
            ))}
          </select>
          {!disabled && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Nouveau véhicule"
              onClick={() => setNewCar((x) => !x)}
            >
              <Plus />
            </Button>
          )}
        </div>
        {newCar && (
          <div className="space-y-2 rounded-md border p-2">
            <Input
              placeholder="Immatriculation"
              value={v.plate}
              onChange={(e) => setV({ ...v, plate: e.target.value })}
            />
            <select
              className={selectCls}
              value={v.make}
              onChange={(e) => setV({ ...v, make: e.target.value })}
              aria-label="Marque"
            >
              <option value="">Marque…</option>
              {MAKES.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <Input
              placeholder="Modèle"
              value={v.model}
              onChange={(e) => setV({ ...v, model: e.target.value })}
            />
            <Input
              placeholder="Kilométrage"
              inputMode="numeric"
              value={v.mileage}
              onChange={(e) => setV({ ...v, mileage: e.target.value })}
            />
            <Button
              type="button"
              size="sm"
              disabled={busy || !v.plate.trim()}
              onClick={() => void createCar()}
            >
              Ajouter le véhicule
            </Button>
          </div>
        )}
      </div>
      {msg && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {msg}
        </p>
      )}
    </div>
  );
}
