import { describe, expect, it } from "vitest";
import { allowedKinds, dayAnomalies, dayState, parisDay, parisTime, parisToUtc, punchError, workedMinutes, type Punch } from "@/lib/punch";

const p = (kind: Punch["kind"], at: string): Punch => ({ kind, at });
const full = [p("arrivee", "2026-11-14T07:00:00Z"), p("pause_debut", "2026-11-14T11:00:00Z"), p("pause_fin", "2026-11-14T12:00:00Z"), p("depart", "2026-11-14T16:00:00Z")];

describe("enchaînement des pointages", () => {
  it("n'autorise que l'arrivée en début de journée", () => {
    expect(allowedKinds([])).toEqual(["arrivee"]);
    expect(punchError([], "depart")).toMatch(/arrivée/);
  });
  it("autorise pause ou départ après l'arrivée", () => expect(allowedKinds([full[0]!])).toEqual(["pause_debut", "depart"]));
  it("exige la fin de pause avant de repartir", () => {
    expect(allowedKinds(full.slice(0, 2))).toEqual(["pause_fin"]);
    expect(punchError(full.slice(0, 2), "depart")).toMatch(/fin de pause/);
  });
  it("clôt la journée après le départ", () => {
    expect(dayState(full)).toBe("parti");
    expect(allowedKinds(full)).toEqual([]);
    expect(punchError(full, "arrivee")).toMatch(/terminée/);
  });
  it("refuse un doublon", () => expect(punchError([full[0]!], "arrivee")).not.toBeNull());
});

describe("minutes travaillées", () => {
  it("déduit la pause : 9 h - 1 h = 8 h", () => {
    expect(workedMinutes(full, new Date())).toEqual({ minutes: 480, complete: true, pauseMinutes: 60 });
  });
  it("compte jusqu'à maintenant tant que la journée est ouverte", () => {
    expect(workedMinutes([full[0]!], new Date("2026-11-14T09:30:00Z"))).toEqual({ minutes: 150, complete: false, pauseMinutes: 0 });
  });
  it("ne compte pas le temps de pause en cours", () => {
    expect(workedMinutes(full.slice(0, 2), new Date("2026-11-14T11:30:00Z"))).toMatchObject({ minutes: 240, pauseMinutes: 30, complete: false });
  });
  it("ignore l'ordre d'arrivée des lignes", () => expect(workedMinutes([...full].reverse(), new Date()).minutes).toBe(480));
});

describe("heure de Paris", () => {
  it("convertit en hiver (UTC+1) et en été (UTC+2)", () => {
    expect(parisToUtc("2026-11-14", "08:00").toISOString()).toBe("2026-11-14T07:00:00.000Z");
    expect(parisToUtc("2026-07-14", "08:00").toISOString()).toBe("2026-07-14T06:00:00.000Z");
  });
  it("gère le changement d'heure", () => {
    expect(parisToUtc("2026-03-29", "12:00").toISOString()).toBe("2026-03-29T10:00:00.000Z");
    expect(parisToUtc("2026-10-25", "12:00").toISOString()).toBe("2026-10-25T11:00:00.000Z");
  });
  it("retrouve le jour et l'heure à Paris, même près de minuit", () => {
    expect(parisDay("2026-11-14T23:30:00Z")).toBe("2026-11-15");
    expect(parisTime("2026-11-14T07:05:00Z")).toBe("08:05");
  });
});

describe("anomalies", () => {
  it("signale un départ oublié", () => expect(dayAnomalies([full[0]!])).toContain("Départ non pointé"));
  it("signale l'absence de pause sur une longue journée", () => {
    expect(dayAnomalies([p("arrivee", "2026-11-14T07:00:00Z"), p("depart", "2026-11-14T15:00:00Z")])).toContain("Aucune pause pointée");
  });
  it("ne signale rien pour une journée normale", () => expect(dayAnomalies(full)).toEqual([]));
});

import { sequenceError } from "@/lib/punch";
describe("sequenceError", () => {
  it("accepte une journée cohérente", () => expect(sequenceError(full)).toBeNull());
  it("refuse un départ avant l'arrivée", () => expect(sequenceError([p("depart", "2026-11-14T06:00:00Z"), p("arrivee", "2026-11-14T07:00:00Z")])).not.toBeNull());
  it("refuse une fin de pause sans début", () => expect(sequenceError([full[0]!, p("pause_fin", "2026-11-14T12:00:00Z")])).not.toBeNull());
});
