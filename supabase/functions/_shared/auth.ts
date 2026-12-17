import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { anonKey, backendUrl, serviceRoleKey } from "./http.ts";

export function adminClient() {
  return createClient(backendUrl(), serviceRoleKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function authenticatedUser(request: Request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication required");
  }
  const client = createClient(backendUrl(), anonKey(), {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error("Authentication required");
  return data.user;
}

export async function ensureGuestProfile(client: SupabaseClient, userId: string) {
  const { data: current, error: lookupError } = await client
    .from("guest_profiles")
    .select("guest_label")
    .eq("user_id", userId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (current) return current.guest_label as string;

  for (let attempt = 0; attempt < 12; attempt++) {
    const guestLabel = `Guest-${Math.floor(1000 + Math.random() * 9000)}`;
    const { data, error } = await client
      .from("guest_profiles")
      .insert({ user_id: userId, guest_label: guestLabel })
      .select("guest_label")
      .single();
    if (!error && data) return data.guest_label as string;
    if (!error) throw new Error("Guest profile insert returned no row");
    if (error.code !== "23505") throw error;

    const { data: racedProfile, error: racedLookupError } = await client
      .from("guest_profiles")
      .select("guest_label")
      .eq("user_id", userId)
      .maybeSingle();
    if (racedLookupError) throw racedLookupError;
    if (racedProfile) return racedProfile.guest_label as string;
  }
  throw new Error("Could not allocate a guest label");
}
