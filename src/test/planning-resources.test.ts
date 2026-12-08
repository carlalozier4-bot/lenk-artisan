import { describe, expect, it } from "vitest";
import { assigneesOf, rowsByEmployee } from "@/lib/planning-resources";

const emps = [{ id: "e1", name: "Karim", team_id: "t1" }, { id: "e2", name: "Julien", team_id: null }, { id: "e3", name: "Mehdi", team_id: "t1" }];
const p = (id: string, s: string, e: string, extra = {}) => ({ id, name: id, start_date: s, end_date: e, ...extra });

describe("planning par salarié", () => {
  it("réunit affectations, ancienne affectation et équipe, sans doublon", () => {
    const ids = assigneesOf(p("c1", "2026-11-02", "2026-11-10", { assigned_employee_id: "e2", assigned_team_id: "t1" }), [{ project_id: "c1", employee_id: "e1" }], emps);
    expect(ids.sort()).toEqual(["e1", "e2", "e3"]);
  });
  it("une ligne par salarié, barres bornées au mois", () => {
    const rows = rowsByEmployee([p("c1", "2026-10-28", "2026-11-05")], [{ project_id: "c1", employee_id: "e2" }], emps, 2026, 10);
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.employee.id === "e2")!.bars[0]).toMatchObject({ startDay: 1, endDay: 5, lane: 0 });
    expect(rows.find((r) => r.employee.id === "e1")!.bars).toHaveLength(0);
  });
  it("deux chantiers qui se chevauchent passent sur deux pistes ; les dates propres au salarié priment", () => {
    const rows = rowsByEmployee([p("c1", "2026-11-02", "2026-11-12"), p("c2", "2026-11-10", "2026-11-20")], [{ project_id: "c1", employee_id: "e2" }, { project_id: "c2", employee_id: "e2", start_date: "2026-11-15", end_date: "2026-11-18" }], emps, 2026, 10);
    const bars = rows.find((r) => r.employee.id === "e2")!.bars;
    expect(bars.map((b) => b.lane)).toEqual([0, 0]);
    expect(bars[1]).toMatchObject({ startDay: 15, endDay: 18 });
    const over = rowsByEmployee([p("c1", "2026-11-02", "2026-11-12"), p("c2", "2026-11-10", "2026-11-20")], [{ project_id: "c1", employee_id: "e2" }, { project_id: "c2", employee_id: "e2" }], emps, 2026, 10);
    expect(over.find((r) => r.employee.id === "e2")!.lanes).toBe(2);
  });
  it("ignore les chantiers clôturés ou non datés", () => {
    const rows = rowsByEmployee([p("c1", "2026-11-02", "2026-11-12", { status: "Clôturé" }), { id: "c2", name: "c2" }], [{ project_id: "c1", employee_id: "e2" }, { project_id: "c2", employee_id: "e2" }], emps, 2026, 10);
    expect(rows.every((r) => r.bars.length === 0)).toBe(true);
  });
});
