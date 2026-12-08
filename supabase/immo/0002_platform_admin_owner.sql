-- Administratrice de la plateforme LENK Immo (propriétaire du logiciel). Sans effet si le compte n'existe pas encore.
insert into public.platform_admins (user_id) select id from auth.users where lower(email) = 'carlalozier4@gmail.com' on conflict (user_id) do nothing;
