import { describe, expect, it } from "vitest";
import { planningIcs } from "@/lib/planning-ics";

const p = (over = {}) => ({ id: "11111111", code: "CHT-1", name: "Villa, Dupont", address: "1 rue A; Lyon", start: "2026-11-02", end: "2026-11-06", status: "En cours", who: "Équipe A", ...over });
describe("export du planning (.ics)", () => {
  const ics = planningIcs([p(), p({ id: "2", start: null }), p({ id: "3", status: "Annulé" })], "LENK", new Date("2026-11-16T10:00:00Z"));
  it("un événement par chantier daté, journée entière, fin exclusive", () => {
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261102"); expect(ics).toContain("DTEND;VALUE=DATE:20261107");
  });
  it("échappe les virgules et points-virgules, lignes CRLF", () => {
    expect(ics).toContain("SUMMARY:Villa\\, Dupont (Équipe A)"); expect(ics).toContain("LOCATION:1 rue A\; Lyon");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true); expect(ics).not.toMatch(/[^\r]\n/);
  });
});

import { portalExpiry } from "@/lib/client-portal";
describe("validité de l'espace client", () => {
  const now = Date.parse("2026-11-16T12:00:00Z");
  it("fin de chantier + 7 jours", () => { expect(portalExpiry("2026-12-01", now).toISOString().slice(0, 10)).toBe("2026-12-08"); });
  it("30 jours sans date de fin", () => { expect(portalExpiry(null, now).toISOString().slice(0, 10)).toBe("2026-12-16"); });
  it("au moins 7 jours si le chantier est fini depuis longtemps", () => { expect(portalExpiry("2026-01-01", now).toISOString().slice(0, 10)).toBe("2026-11-23"); });
});
