/** Planning par salarié : qui travaille sur quel chantier (affectations, ancienne affectation unique et équipe), et mise en barres sur un mois. */
export type PlanEmployee = { id: string; name: string; team_id?: string | null };
export type PlanAssignment = { project_id: string; employee_id: string; start_date?: string | null; end_date?: string | null };
export type PlanProject = { id: string; name: string; start_date?: string | null; end_date?: string | null; assigned_employee_id?: string | null; assigned_team_id?: string | null; status?: string };

/** Salariés d'un chantier : affectations, ancienne affectation individuelle, et membres de l'équipe affectée. Sans doublon. */
export function assigneesOf(p: PlanProject, assignments: readonly PlanAssignment[], employees: readonly PlanEmployee[]): string[] {
  const ids = new Set<string>();
  for (const a of assignments) if (a.project_id === p.id) ids.add(a.employee_id);
  if (p.assigned_employee_id) ids.add(p.assigned_employee_id);
  if (p.assigned_team_id) for (const e of employees) if (e.team_id === p.assigned_team_id) ids.add(e.id);
  return employees.filter((e) => ids.has(e.id)).map((e) => e.id);
}

export type Bar = { project: PlanProject; startDay: number; endDay: number; lane: number };
export type EmployeeRow = { employee: PlanEmployee; bars: Bar[]; lanes: number };
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Une ligne par salarié ; une barre par chantier daté qui recoupe le mois (jours 1 à N). Deux chantiers qui se chevauchent passent sur deux pistes. */
export function rowsByEmployee(projects: readonly PlanProject[], assignments: readonly PlanAssignment[], employees: readonly PlanEmployee[], year: number, month: number): EmployeeRow[] {
  const days = new Date(year, month + 1, 0).getDate(), first = iso(year, month, 1), last = iso(year, month, days);
  return employees.map((employee) => {
    const mine = projects.filter((p) => p.start_date && p.end_date && p.status !== "Clôturé" && assigneesOf(p, assignments, employees).includes(employee.id) && p.start_date <= last && p.end_date >= first)
      .map((project) => {
        const own = assignments.find((a) => a.project_id === project.id && a.employee_id === employee.id), s = own?.start_date || project.start_date!, e = own?.end_date || project.end_date!;
        return { project, s, e };
      })
      .filter((x) => x.s <= last && x.e >= first)
      .sort((a, b) => a.s.localeCompare(b.s) || a.e.localeCompare(b.e));
    const laneEnd: number[] = [];
    const bars = mine.map(({ project, s, e }) => {
      const startDay = s < first ? 1 : Number(s.slice(8, 10)), endDay = e > last ? days : Number(e.slice(8, 10));
      let lane = laneEnd.findIndex((end) => end < startDay);
      if (lane < 0) { lane = laneEnd.length; laneEnd.push(endDay); } else laneEnd[lane] = endDay;
      return { project, startDay, endDay, lane };
    });
    return { employee, bars, lanes: Math.max(laneEnd.length, 1) };
  });
}
