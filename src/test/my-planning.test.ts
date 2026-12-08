import { describe, expect, it } from "vitest";
import { groupMyPlanning } from "@/lib/my-planning";

const it_ = (id: string, start: string | null, end: string | null) => ({ id, name: id, address: "", start, end, status: "En cours" });
describe("planning du salarié", () => {
  it("range en cours, à venir, récents et sans date", () => {
    const g = groupMyPlanning([it_("a", "2026-11-10", "2026-11-20"), it_("b", "2026-11-25", "2026-12-05"), it_("c", "2026-11-01", "2026-11-14"), it_("d", "2026-09-01", "2026-09-10"), it_("e", null, null)], "2026-11-17");
    expect(g.current.map((x) => x.id)).toEqual(["a"]);
    expect(g.upcoming.map((x) => x.id)).toEqual(["b"]);
    expect(g.recent.map((x) => x.id)).toEqual(["c"]);
    expect(g.undated.map((x) => x.id)).toEqual(["e"]);
  });
});

import { itemsOnDay, monthGrid } from "@/lib/my-planning";
describe("calendrier du salarié", () => {
  it("grille de novembre 2026 : semaines du lundi au dimanche", () => {
    const g = monthGrid(2026, 10);
    expect(g[0]![0]).toBe("2026-10-26");
    expect(g.at(-1)!.at(-1)).toBe("2026-12-06");
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
  it("chantiers d'un jour", () => {
    const list = [it_("a", "2026-11-10", "2026-11-20"), it_("b", "2026-11-20", "2026-11-25"), it_("c", null, null)];
    expect(itemsOnDay(list, "2026-11-20").map((x) => x.id)).toEqual(["a", "b"]);
    expect(itemsOnDay(list, "2026-11-09")).toEqual([]);
  });
});
