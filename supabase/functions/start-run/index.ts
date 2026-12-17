import { adminClient, authenticatedUser, ensureGuestProfile } from "../_shared/auth.ts";
import { handleOptions, jsonResponse } from "../_shared/http.ts";

Deno.serve(async (request) => {
  const preflight = handleOptions(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const user = await authenticatedUser(request);
    const admin = adminClient();
    const guestLabel = await ensureGuestProfile(admin, user.id);
    const { data: stats, error: statsError } = await admin
      .from("guest_profiles")
      .select("guest_label,total_xp,level,best_score,total_play_seconds,games_played")
      .eq("user_id", user.id)
      .single();
    if (statsError) throw statsError;
    const now = new Date();
    const { data: active, error: activeError } = await admin
      .from("run_sessions")
      .select("id, seed")
      .eq("user_id", user.id)
      .is("submitted_at", null)
      .gt("expires_at", now.toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (activeError) throw activeError;
    if (active) {
      return jsonResponse({
        sessionId: active.id,
        seed: Number(active.seed),
        guestLabel,
        stats: {
          guestLabel: stats.guest_label,
          xp: stats.total_xp,
          level: stats.level,
          bestScore: stats.best_score,
          playSeconds: stats.total_play_seconds,
          gamesPlayed: stats.games_played,
        },
      });
    }

    const activeSince = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
    const { count, error: countError } = await admin
      .from("run_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", activeSince);
    if (countError) throw countError;
    if ((count ?? 0) >= 10) {
      return jsonResponse({ error: "Terlalu banyak run baru. Coba lagi sebentar." }, 429);
    }

    const seedBytes = crypto.getRandomValues(new Uint32Array(1));
    const seed = seedBytes[0] || 1;
    const { data: created, error: createError } = await admin
      .from("run_sessions")
      .insert({
        user_id: user.id,
        seed,
        expires_at: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
      })
      .select("id, seed")
      .single();
    if (createError) throw createError;

    return jsonResponse({
      sessionId: created.id,
      seed: Number(created.seed),
      guestLabel,
      stats: {
        guestLabel: stats.guest_label,
        xp: stats.total_xp,
        level: stats.level,
        bestScore: stats.best_score,
        playSeconds: stats.total_play_seconds,
        gamesPlayed: stats.games_played,
      },
    });
  } catch (error) {
    console.error("start-run failed:", error);
    const authenticationError = error instanceof Error && error.message === "Authentication required";
    return jsonResponse(
      { error: authenticationError ? "Authentication required" : "Could not start this run." },
      authenticationError ? 401 : 500,
    );
  }
});
