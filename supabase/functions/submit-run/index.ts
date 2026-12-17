import { adminClient, authenticatedUser } from "../_shared/auth.ts";
import { replayRun, type Direction } from "../_shared/game-rules.ts";
import { handleOptions, jsonResponse } from "../_shared/http.ts";

const allowedResults = new Set(["game-over", "win", "reset"]);

Deno.serve(async (request) => {
  const preflight = handleOptions(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const user = await authenticatedUser(request);
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 100_000) {
      return jsonResponse({ error: "Run input is too large." }, 413);
    }
    const rawBody = await request.text();
    if (rawBody.length > 100_000) {
      return jsonResponse({ error: "Run input is too large." }, 413);
    }
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Run input is not valid JSON." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Run input is not valid." }, 400);
    }
    const payload = body as { sessionId?: unknown; result?: unknown; moves?: unknown };
    const sessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
    const result = typeof payload.result === "string" ? payload.result : "";
    const moves = payload.moves;
    const validDirections = new Set(["up", "down", "left", "right"]);
    if (!sessionId || !allowedResults.has(result) || !Array.isArray(moves) ||
      moves.length > 5000 || !moves.every(move => validDirections.has(move))) {
      return jsonResponse({ error: "Data run tidak valid." }, 400);
    }

    const admin = adminClient();
    const { data: session, error: sessionError } = await admin
      .from("run_sessions")
      .select("id, seed, expires_at, submitted_at")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (sessionError) throw sessionError;
    if (!session || session.submitted_at || new Date(session.expires_at).getTime() <= Date.now()) {
      return jsonResponse({ error: "Sesi run tidak berlaku atau sudah digunakan." }, 409);
    }

    let replay: ReturnType<typeof replayRun>;
    try {
      replay = replayRun(Number(session.seed), moves as Direction[]);
    } catch {
      return jsonResponse({ error: "Run input could not be verified." }, 400);
    }
    if ((result === "game-over" && replay.terminal !== "collision") ||
      (result === "win" && replay.terminal !== "win") ||
      (result === "reset" && replay.terminal !== "active")) {
      return jsonResponse({ error: "Replay run tidak cocok." }, 400);
    }

    const xp = replay.score * 10 + Math.floor(replay.durationSeconds / 60);
    const { data: stats, error: recordError } = await admin.rpc("record_verified_run", {
      p_session_id: session.id,
      p_user_id: user.id,
      p_score: replay.score,
      p_duration_seconds: replay.durationSeconds,
      p_xp: xp,
    });
    if (recordError) throw recordError;
    return jsonResponse({ verified: true, run: { score: replay.score, xp, durationSeconds: replay.durationSeconds }, stats });
  } catch (error) {
    console.error("submit-run failed:", error);
    const authenticationError = error instanceof Error && error.message === "Authentication required";
    return jsonResponse(
      { error: authenticationError ? "Authentication required" : "Could not verify this run." },
      authenticationError ? 401 : 500,
    );
  }
});
