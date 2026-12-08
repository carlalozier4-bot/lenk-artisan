-- Forfait IA « Catalogue » : chaque synchronisation avec le fournisseur d'annonces consomme un crédit (quota offert mensuel, puis packs).
alter table public.ai_tool_credits drop constraint if exists ai_tool_credits_tool_check;
alter table public.ai_tool_credits add constraint ai_tool_credits_tool_check check (tool in ('diagnostics','dictees','catalogue'));
alter table public.ai_tool_usage drop constraint if exists ai_tool_usage_tool_check;
alter table public.ai_tool_usage add constraint ai_tool_usage_tool_check check (tool in ('diagnostics','dictees','catalogue'));
