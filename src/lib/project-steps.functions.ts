import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

type Db = import('@supabase/supabase-js').SupabaseClient;
export type ProjectStep = { id: string; project_id: string; quote_id: string | null; name: string; amount_ht: number; done: boolean; done_at: string | null };

export const listProjectSteps = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), projectId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as Db;
  const r = await db.from('project_steps').select('id,project_id,quote_id,name,amount_ht,done,done_at').eq('company_id', data.companyId).eq('project_id', data.projectId).order('created_at').order('line_index');
  if (r.error) throw new Error('Étapes illisibles');
  return (r.data ?? []).map(s => ({ ...s, amount_ht: Number(s.amount_ht) })) as ProjectStep[];
});

export const setProjectStepsDone = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), projectId: z.string().uuid(), stepId: z.string().uuid().optional(), done: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as Db;
  let q = db.from('project_steps').update({ done: data.done }).eq('company_id', data.companyId).eq('project_id', data.projectId);
  if (data.stepId) q = q.eq('id', data.stepId);
  const r = await q;
  if (r.error) throw new Error('Mise à jour impossible');
  return { ok: true };
});
