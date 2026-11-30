import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { reconcileAccountState, type PaperAccountState } from "@/lib/paper-engine";

/**
 * Server-Side Verified Account Sync (`POST /api/account/sync`).
 * Authenticates the caller's Supabase JWT, recomputes ledger-verified cash server-side
 * (ignoring any browser-tampered `availableCash` or `startingCapital`), and persists to Supabase.
 */
export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured on the server." },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ ok: false, error: "Missing authorization token." }, { status: 401 });
  }

  let body: { state?: PaperAccountState };
  try {
    body = (await request.json()) as { state?: PaperAccountState };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body?.state || typeof body.state !== "object") {
    return NextResponse.json({ ok: false, error: "Missing account state payload." }, { status: 400 });
  }

  // Create a user-scoped client with the caller's JWT so RLS and auth.getUser() enforce identity
  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !userData?.user?.id) {
    return NextResponse.json({ ok: false, error: "Invalid or expired session." }, { status: 401 });
  }

  const userId = userData.user.id;

  // Recompute cash strictly from the immutable ledger — never trust browser-supplied availableCash
  const verifiedState = reconcileAccountState(body.state);

  const { error: accErr } = await supabase.from("tradeguru_accounts").upsert(
    {
      user_id: userId,
      starting_capital: verifiedState.startingCapital,
      challenge_id: verifiedState.challengeId,
      available_cash: verifiedState.availableCash,
      brokerage_plan: verifiedState.brokeragePlan,
      simulate_slippage: verifiedState.simulateSlippage,
      slippage_bps: verifiedState.slippageBps,
      confirm_before_order: verifiedState.confirmBeforeOrder,
      auto_refill_enabled: verifiedState.autoRefillEnabled,
      auto_refill_threshold: verifiedState.autoRefillThreshold,
      reset_count: verifiedState.resetCount,
      risk_limits: verifiedState.riskLimits,
      notification_prefs: verifiedState.notificationPrefs,
      watchlist: verifiedState.watchlist,
      completed_course_ids: verifiedState.completedCourseIds,
      quiz_scores: verifiedState.quizScores,
      prerequisites: verifiedState.prerequisites,
      snapshot_state: verifiedState,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (accErr) {
    return NextResponse.json(
      { ok: false, error: accErr.message || "Failed to persist verified account state." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    verifiedCash: verifiedState.availableCash,
    startingCapital: verifiedState.startingCapital,
  });
}
