-- Appliquée via MCP. Option 1 : chantiers VIP inclus par offre, supplément au-delà.
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS vip_activated_at timestamptz;
UPDATE public.projects SET vip_activated_at = coalesce(vip_activated_at, now()) WHERE vip_required AND vip_activated_at IS NULL;
CREATE TABLE IF NOT EXISTS public.vip_plan_limits (
  plan text PRIMARY KEY,
  included_chantiers integer NOT NULL DEFAULT 5 CHECK (included_chantiers >= 0),
  extra_price_cents integer NOT NULL DEFAULT 200 CHECK (extra_price_cents >= 0)
);
ALTER TABLE public.vip_plan_limits ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.vip_plan_limits TO service_role;
INSERT INTO public.vip_plan_limits(plan, included_chantiers, extra_price_cents) VALUES ('essai',1,200),('autonome',5,200),('visio',5,200),('delegation',5,200) ON CONFLICT (plan) DO NOTHING;
