-- Socle LENK OS, migration 20261113103220 (0005_stock_depot_movement), copiée depuis l'historique de la base BTP.
CREATE FUNCTION public.record_depot_stock_movement(_company uuid,_inventory uuid,_quantity numeric,_key uuid,_notes text) RETURNS public.stock_movements LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT public.record_stock_movement(_company,_inventory,NULL::uuid,_quantity,_key,_notes) $$;
REVOKE ALL ON FUNCTION public.record_depot_stock_movement(uuid,uuid,numeric,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_depot_stock_movement(uuid,uuid,numeric,uuid,text) TO authenticated;
;
