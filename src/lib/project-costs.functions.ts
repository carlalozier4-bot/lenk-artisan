import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const getProjectCosts = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const result = await context.supabase.from('project_disbursements').select('*').eq('company_id', data.companyId);
  if (result.error) throw new Error('Les coûts chantier ne sont pas accessibles');
  return result.data;
});