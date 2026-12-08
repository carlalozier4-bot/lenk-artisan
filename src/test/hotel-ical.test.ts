import { describe, expect, it } from "vitest";
import {
  importedGuestName,
  isBlockedOnly,
  isOwnFeed,
  parseIcs,
  planSync,
  safeCalendarUrl,
  unitIcs,
} from "@/lib/hotel-ical";

// Formats réels simplifiés : Airbnb (DATE, « Reserved » + « Not available »), Booking.com (« CLOSED - Not available »).
const AIRBNB = [
  "BEGIN:VCALENDAR",
  "PRODID:-//Airbnb Inc//Hosting Calendar 1.0//EN",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20261218",
  "DTSTART;VALUE=DATE:20261215",
  "UID:1418fb94e984-abc@airbnb.com",
  "DESCRIPTION:Reservation URL: https://www.airbnb.com/hosting/reservations/details/HM\r\n 123\\nPhone Number (Last 4 Digits): 1234",
  "SUMMARY:Reserved",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20270105",
  "DTSTART;VALUE=DATE:20270103",
  "UID:blocked-1@airbnb.com",
  "SUMMARY:Airbnb (Not available)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20261010",
  "DTSTART;VALUE=DATE:20261008",
  "UID:past@airbnb.com",
  "SUMMARY:Reserved",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("Lecture d'un calendrier iCal", () => {
  it("lit les séjours Airbnb, avec lignes continuées", () => {
    const ev = parseIcs(AIRBNB);
    expect(ev).toHaveLength(3);
    expect(ev[0]).toMatchObject({
      uid: "1418fb94e984-abc@airbnb.com",
      start: "2026-12-15",
      end: "2026-12-18",
      summary: "Reserved",
    });
    expect(ev[0]?.description).toContain("HM123");
  });
  it("accepte les dates-heures et les événements sans fin", () => {
    const ev = parseIcs(
      "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:x\nDTSTART:20261220T150000Z\nSUMMARY:CLOSED - Not available\nEND:VEVENT\nEND:VCALENDAR",
    );
    expect(ev[0]).toMatchObject({ start: "2026-12-20", end: "2026-12-21" });
    expect(isBlockedOnly(ev[0]!)).toBe(true);
  });
  it("refuse une page qui n'est pas un calendrier", () =>
    expect(() => parseIcs("<html>Connexion</html>")).toThrow());
});

describe("Plan de synchronisation", () => {
  const today = "2026-11-24";
  const ev = parseIcs(AIRBNB);
  it("crée les réservations à venir, ignore le passé et les dates bloquées à la main", () => {
    const p = planSync(ev, [], today, false);
    expect(p.create.map((e) => e.uid)).toEqual(["1418fb94e984-abc@airbnb.com"]);
    expect(p.skipped).toBe(2);
    expect(planSync(ev, [], today, true).create).toHaveLength(2);
  });
  it("déplace un séjour dont les dates ont changé et annule un séjour disparu", () => {
    const existing = [
      {
        id: "b1",
        external_uid: "1418fb94e984-abc@airbnb.com",
        arrival: "2026-12-14",
        departure: "2026-12-18",
        status: "Confirmée",
        needs_completion: true,
      },
      {
        id: "b2",
        external_uid: "gone@airbnb.com",
        arrival: "2027-01-10",
        departure: "2027-01-12",
        status: "Confirmée",
        needs_completion: false,
      },
      {
        id: "b3",
        external_uid: "old@airbnb.com",
        arrival: "2026-11-01",
        departure: "2026-11-03",
        status: "Terminée",
        needs_completion: false,
      },
    ];
    const p = planSync(ev, existing, today, false);
    expect(p.create).toHaveLength(0);
    expect(p.move).toEqual([{ id: "b1", event: ev[0] }]);
    expect(p.cancel).toEqual(["b2"]);
  });
  it("nomme le séjour importé", () => {
    expect(importedGuestName(ev[0]!, "Airbnb")).toBe("Réservation Airbnb (à compléter)");
    expect(importedGuestName({ ...ev[0]!, summary: "Martin Sophie" }, "Booking.com")).toBe(
      "Martin Sophie (à compléter)",
    );
  });
});

describe("Export et sécurité", () => {
  it("publie les nuits réservées sans nom ni montant, et ne se réimporte pas", () => {
    const ics = unitIcs(
      "Gîte Le Chêne",
      [
        { id: "b1", arrival: "2026-12-22", departure: "2026-12-26", status: "Confirmée" },
        { id: "b2", arrival: "2026-12-27", departure: "2026-12-29", status: "Annulée" },
      ],
      "20261124T080000Z",
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20261222");
    expect(ics).toContain("DTEND;VALUE=DATE:20261226");
    expect(ics).not.toContain("20261227");
    const back = parseIcs(ics);
    expect(back).toHaveLength(1);
    expect(isOwnFeed(back[0]!)).toBe(true);
  });
  it("n'accepte que des liens https publics", () => {
    expect(safeCalendarUrl("webcal://www.airbnb.fr/calendar/ical/1.ics?s=x").protocol).toBe(
      "https:",
    );
    expect(() => safeCalendarUrl("http://example.com/a.ics")).toThrow();
    expect(() => safeCalendarUrl("https://127.0.0.1/a.ics")).toThrow();
    expect(() => safeCalendarUrl("https://localhost/a.ics")).toThrow();
  });
});
