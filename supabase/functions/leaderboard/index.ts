import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { anonKey, backendUrl, corsHeaders, handleOptions, jsonResponse, serviceRoleKey } from "../_shared/http.ts";

Deno.serve(async (request) => {
  const preflight = handleOptions(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }
    const auth = createClient(backendUrl(), anonKey(), {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: authError } = await auth.auth.getUser();
    if (authError || !userData.user) return jsonResponse({ error: "Authentication required" }, 401);

    const admin = createClient(backendUrl(), serviceRoleKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const columns = "guest_label,total_xp,level,best_score,total_play_seconds,games_played";
    const [xp, score, time] = await Promise.all([
      admin.from("guest_profiles").select(columns).gt("games_played", 0)
        .order("total_xp", { ascending: false }).order("best_score", { ascending: false }).limit(10),
      admin.from("guest_profiles").select(columns).gt("games_played", 0)
        .order("best_score", { ascending: false }).order("total_xp", { ascending: false }).limit(10),
      admin.from("guest_profiles").select(columns).gt("games_played", 0)
        .order("total_play_seconds", { ascending: false }).order("total_xp", { ascending: false }).limit(10),
    ]);
    const error = xp.error || score.error || time.error;
    if (error) throw error;

    return new Response(JSON.stringify({
      xp: xp.data,
      score: score.data,
      time: time.data,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("leaderboard failed:", error);
    return jsonResponse({ error: "Leaderboard is temporarily unavailable." }, 500);
  }
});
