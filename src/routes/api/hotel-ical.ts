import { createFileRoute } from "@tanstack/react-router";
import { unitIcs } from "@/lib/hotel-ical";

/**
 * Calendrier d'export d'un hébergement, protégé par son jeton secret : à coller dans Airbnb, Booking.com, Abritel…
 * pour qu'ils bloquent les nuits réservées dans LENK OS. Aucun nom ni montant n'est publié.
 */
async function run(request: Request) {
  const token = (new URL(request.url).searchParams.get("t") ?? "").replace(/\.ics$/i, "");
  if (!/^[0-9a-f]{48}$/.test(token)) return new Response("Introuvable", { status: 404 });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const unit = await db
    .from("hotel_units")
    .select("id,name,company_id")
    .eq("ical_token", token)
    .maybeSingle();
  if (unit.error || !unit.data) return new Response("Introuvable", { status: 404 });
  const u = unit.data as { id: string; name: string; company_id: string };
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const bookings = await db
    .from("hotel_bookings")
    .select("id,arrival,departure,status")
    .eq("company_id", u.company_id)
    .eq("unit_id", u.id)
    .gte("departure", since)
    .not("status", "in", '("Annulée","No-show")')
    .order("arrival")
    .limit(2000);
  if (bookings.error) return new Response("Erreur lecture", { status: 500 });
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  return new Response(
    unitIcs(
      u.name,
      (bookings.data ?? []) as { id: string; arrival: string; departure: string; status: string }[],
      stamp,
    ),
    {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Cache-Control": "private, max-age=300",
        "Content-Disposition": 'inline; filename="lenk-hebergement.ics"',
      },
    },
  );
}

export const Route = createFileRoute("/api/hotel-ical")({
  server: { handlers: { GET: ({ request }) => run(request) } },
});
