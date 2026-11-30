/**
 * @module lib/cloud-sync
 * @description Offline-first Supabase cloud synchronization queue with server-verified cash reconciliation,
 * exponential backoff, and idempotency.
 *
 * Reliability & Integrity Design:
 * - LocalStorage acts as immediate write-ahead persistence; `reconcileAccountState` enforces ledger-derived
 *   cash on both load and sync so browser tampering cannot inflate balances.
 * - Authenticated cloud writes route through `POST /api/account/sync` so the server validates the user JWT
 *   and recomputes `available_cash` from the immutable ledger before persisting to `tradeguru_accounts`.
 */

import { computeBackoffDelayMs } from "./market-provider";
import { reconcileAccountState, type PaperAccountState } from "./paper-engine";
import { getSupabase } from "./supabase";

export type CloudSyncStatus = "LOCAL_ONLY" | "SYNCING" | "SYNCED" | "OFFLINE_FALLBACK";

type PendingSyncJob = {
  userId: string;
  state: PaperAccountState;
  attempts: number;
  nextRetryAt: number;
};

const PENDING_QUEUE_KEY = "tradeguru_pending_sync_v1";

function savePendingJob(job: PendingSyncJob | null) {
  if (typeof window === "undefined") return;
  try {
    if (!job) window.localStorage.removeItem(PENDING_QUEUE_KEY);
    else window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(job));
  } catch {
    /* ignore quota errors */
  }
}

export function getPendingSyncJob(): PendingSyncJob | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as PendingSyncJob) : null;
  } catch {
    return null;
  }
}

export async function pullAccountFromCloud(userId: string): Promise<PaperAccountState | null> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return null;
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("tradeguru_accounts")
      .select("snapshot_state")
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !data?.snapshot_state || typeof data.snapshot_state !== "object") {
      return null;
    }
    const snap = data.snapshot_state as Partial<PaperAccountState>;
    if (typeof snap.availableCash !== "number") return null;
    return reconcileAccountState(snap as PaperAccountState);
  } catch {
    return null;
  }
}

/**
 * Idempotent cloud sync with server-side ledger verification, offline detection, and exponential backoff.
 */
export async function pushAccountToCloud(
  userId: string,
  state: PaperAccountState,
  attempt = 0
): Promise<CloudSyncStatus> {
  const verifiedState = reconcileAccountState(state);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    savePendingJob({
      userId,
      state: verifiedState,
      attempts: attempt + 1,
      nextRetryAt: Date.now() + computeBackoffDelayMs(attempt),
    });
    return "OFFLINE_FALLBACK";
  }

  try {
    const supabase = getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    if (!accessToken) {
      return "LOCAL_ONLY";
    }

    // Route account cash & snapshot persistence through server-verified API (never trust raw browser balance writes)
    const syncRes = await fetch("/api/account/sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ state: verifiedState }),
    });
    if (!syncRes.ok) {
      throw new Error(`Account sync failed (${syncRes.status})`);
    }

    // Ensure normalized `profiles` row exists for RBAC & relational FKs (role cannot be escalated via RLS)
    const { data: authUser } = await supabase.auth.getUser();
    if (authUser?.user?.id === userId) {
      await supabase.from("profiles").upsert(
        {
          id: userId,
          email: authUser.user.email ?? "",
          full_name: typeof authUser.user.user_metadata?.full_name === "string" ? authUser.user.user_metadata.full_name : "",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id", ignoreDuplicates: true }
      );
    }

    // Sync completed Academy courses into normalized `learning_progress`
    if (verifiedState.completedCourseIds.length > 0) {
      const progressRows = verifiedState.completedCourseIds.map((cid) => ({
        user_id: userId,
        course_id: cid,
        status: "COMPLETED",
        best_quiz_score: verifiedState.quizScores[cid] ?? 100,
        updated_at: new Date().toISOString(),
      }));
      await supabase.from("learning_progress").upsert(progressRows, { onConflict: "user_id,course_id" });
    }

    if (verifiedState.journal.length > 0) {
      const latestTrades = verifiedState.journal.slice(0, 25).map((t) => ({
        id: t.id,
        idempotency_key: t.id,
        user_id: userId,
        instrument_id: t.instrumentId,
        symbol: t.symbol,
        exchange: t.exchange,
        segment: t.segment,
        side: t.side,
        product: t.product,
        quantity: t.quantity,
        entry_price: t.entryPrice,
        exit_price: t.exitPrice,
        planned_stop_loss: t.plannedStopLoss ?? null,
        planned_target: t.plannedTarget ?? null,
        gross_pnl: t.grossPnl,
        charges: t.charges,
        net_pnl: t.netPnl,
        exit_reason: t.exitReason,
        followed_stop_loss: t.followedStopLoss,
        strategy: t.strategy,
        emotion: t.emotion,
        post_emotion: t.postEmotion ?? null,
        confidence_level: t.confidenceLevel,
        regime: t.regime,
        rationale: t.rationale,
        reflection: t.reflection,
        opened_at: t.openedAt,
        closed_at: t.closedAt,
      }));
      await supabase.from("tradeguru_journal_trades").upsert(latestTrades, { onConflict: "id" });
    }

    if (verifiedState.refillHistory.length > 0) {
      const refills = verifiedState.refillHistory.slice(0, 20).map((r) => ({
        id: r.id,
        idempotency_key: r.id,
        user_id: userId,
        mode: r.mode,
        reason: r.reason,
        balance_before: r.balanceBefore,
        amount_added: r.amountAdded,
        balance_after: r.balanceAfter,
        closed_positions_count: r.closedPositionsCount,
        cancelled_orders_count: r.cancelledOrdersCount,
        created_at: r.date,
      }));
      await supabase
        .from("tradeguru_refill_history")
        .upsert(refills, { onConflict: "id", ignoreDuplicates: true });
    }

    savePendingJob(null);
    return "SYNCED";
  } catch {
    savePendingJob({
      userId,
      state: verifiedState,
      attempts: attempt + 1,
      nextRetryAt: Date.now() + computeBackoffDelayMs(attempt),
    });
    return "OFFLINE_FALLBACK";
  }
}

export async function flushPendingSyncIfDue(): Promise<CloudSyncStatus | null> {
  const job = getPendingSyncJob();
  if (!job || Date.now() < job.nextRetryAt) return null;
  return pushAccountToCloud(job.userId, job.state, job.attempts);
}
