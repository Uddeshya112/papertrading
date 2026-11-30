/**
 * @module lib/paper-engine
 * @description Core simulated Indian paper trading execution engine (default ₹10,00,000 virtual capital).
 *
 * Supported Order Lifecycle:
 * - Order types: MARKET, LIMIT, AUTO-LIMIT (offset % + wait window), SL, SL-M, BRACKET (OCO SL+Target), COVER.
 * - Product modes: Intraday (MIS), Delivery (CNC), Derivatives Margin (NRML) with DAY & GTC validity.
 * - Risk & Integrity: Enforces IST market hours, SL/Target side invariants, buying power, short-selling rules,
 *   full position netting & excess reversal on both immediate and pending fills, realistic gap-through SL fills,
 *   MIS intraday auto-square-off (3:20 PM IST), DAY order expiry, ledger-verified cash reconciliation,
 *   and immutable audit/journal history.
 */

import {
  calculateIndianCharges,
  calculateRoundTripCharges,
  type BrokeragePlan,
  type ProductType,
} from "./indian-charges";
import {
  getInstrumentById,
  getMarketCloseIso,
  getMarketHoursLabel,
  isDayOrderExpired,
  isIndianMarketOpen,
  isIntradaySquareOffDue,
  normalizeInstrumentId,
  roundToTick,
  type LiveQuote,
  type MarketRegime,
  type PaperInstrument,
} from "./paper-instruments";

export const DEFAULT_VIRTUAL_CAPITAL = 1000000; // ₹10,00,000 default

export type OrderSide = "BUY" | "SELL";
export type OrderType = "MARKET" | "LIMIT" | "AUTO-LIMIT" | "SL" | "SL-M" | "BRACKET" | "COVER";
export type TimeInForce = "DAY" | "GTC";
export type OrderStatus = "PENDING" | "PARTIALLY_FILLED" | "FILLED" | "CANCELLED" | "REJECTED" | "EXPIRED";

export type StrategyTag =
  | "Positional / Delivery"
  | "Intraday Breakout"
  | "Scalping"
  | "VWAP Trend"
  | "RSI / MACD Momentum"
  | "Swing Setup"
  | "Positional / Fundamental"
  | "Options Strategy"
  | "Commodity / Currency"
  | "Algo Forward-Test"
  | "No Strategy (Impulse)";

export type EmotionTag = "Disciplined" | "Calm" | "Confident" | "FOMO" | "Hesitant" | "Revenge" | "Fearful" | "Greedy";

export const STRATEGY_TAGS: StrategyTag[] = [
  "Positional / Delivery",
  "Intraday Breakout",
  "Scalping",
  "VWAP Trend",
  "RSI / MACD Momentum",
  "Swing Setup",
  "Positional / Fundamental",
  "Options Strategy",
  "Commodity / Currency",
  "Algo Forward-Test",
  "No Strategy (Impulse)",
];

export const EMOTION_TAGS: EmotionTag[] = [
  "Disciplined",
  "Calm",
  "Confident",
  "FOMO",
  "Hesitant",
  "Revenge",
  "Fearful",
  "Greedy",
];

export const ACCOUNT_CHALLENGES = [
  { id: "standard_10l", name: "Standard Virtual Account (Default)", capital: 1000000, description: "Default ₹10,00,000 paper trading balance for full NSE/BSE/F&O/MCX practice." },
  { id: "starter_1l", name: "₹1 Lakh Retail Starter Challenge", capital: 100000, description: "Build strict 1% risk discipline on a realistic beginner retail balance." },
  { id: "swing_5l", name: "₹5 Lakh Swing Mastery Challenge", capital: 500000, description: "Ideal for testing multi-day equity swing and intraday breakout systems." },
  { id: "pro_25l", name: "₹25 Lakh Institutional Desk Challenge", capital: 2500000, description: "Practice multi-leg hedged options baskets and portfolio sector limits." },
];

export type PaperOrder = {
  id: string;
  instrumentId: string;
  symbol: string;
  exchange: string;
  side: OrderSide;
  orderType: OrderType;
  product: ProductType;
  tif: TimeInForce;
  quantity: number;
  filledQuantity: number;
  lots: number;
  limitPrice?: number;
  triggerPrice?: number;
  stopLossPrice?: number;
  targetPrice?: number;
  filledPrice?: number;
  slippageAmount: number;
  charges: number;
  status: OrderStatus;
  rejectionReason?: string;
  strategy: StrategyTag;
  emotion: EmotionTag;
  confidenceLevel: number; // 1..5
  regime: MarketRegime;
  rationale: string;
  expiresAt?: string;
  createdAt: string;
  filledAt?: string;
};

export type PaperPosition = {
  id: string;
  instrumentId: string;
  symbol: string;
  exchange: string;
  segment: PaperInstrument["segment"];
  side: OrderSide;
  product: ProductType;
  quantity: number;
  lots: number;
  entryPrice: number;
  stopLossPrice?: number;
  targetPrice?: number;
  marginBlocked: number;
  entryCharges: number;
  strategy: StrategyTag;
  emotion: EmotionTag;
  confidenceLevel: number;
  regime: MarketRegime;
  rationale: string;
  openedAt: string;
};

export type JournalTrade = {
  id: string;
  instrumentId: string;
  symbol: string;
  exchange: string;
  segment: PaperInstrument["segment"];
  side: OrderSide;
  product: ProductType;
  quantity: number;
  entryPrice: number;
  exitPrice: number;
  plannedStopLoss?: number;
  plannedTarget?: number;
  grossPnl: number;
  charges: number;
  netPnl: number;
  exitReason: "MANUAL" | "TARGET_HIT" | "STOP_LOSS_HIT" | "AUTO_SQUARE_OFF" | "AUTO_REFILL_LIQUIDATION";
  followedStopLoss: boolean;
  strategy: StrategyTag;
  emotion: EmotionTag;
  postEmotion?: EmotionTag;
  confidenceLevel: number;
  regime: MarketRegime;
  rationale: string;
  exitReasoning?: string;
  reflection: string;
  screenshotNote?: string;
  openedAt: string;
  closedAt: string;
};

export type PriceAlert = {
  id: string;
  instrumentId: string;
  symbol: string;
  condition: "ABOVE" | "BELOW";
  targetPrice: number;
  note: string;
  active: boolean;
  triggeredAt?: string;
  createdAt: string;
};

export type RefillEvent = {
  id: string;
  date: string;
  mode: "AUTO" | "MANUAL" | "CHALLENGE_SWITCH";
  reason: string;
  balanceBefore: number;
  amountAdded: number;
  balanceAfter: number;
  closedPositionsCount: number;
  cancelledOrdersCount: number;
};

export type RiskLimitsConfig = {
  maxRiskPerTradePct: number;
  maxDailyLossAmount: number;
  maxDrawdownPct: number;
  maxConsecutiveLosses: number;
  maxOpenPositions: number;
  maxSectorExposurePct: number;
};

export type NotificationCategory =
  | "ORDER"
  | "ALERT"
  | "RISK"
  | "TEACHER"
  | "REFILL"
  | "ACADEMY"
  | "CHALLENGE";

export type AppNotification = {
  id: string;
  dedupeKey?: string;
  category: NotificationCategory;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
};

export type NotificationPrefs = {
  priceAlerts: boolean;
  orderExecutions: boolean;
  riskWarnings: boolean;
  teacherFeedback: boolean;
  refillNotices: boolean;
  emailDigestEnabled: boolean;
};

export type PsychologyLog = {
  id: string;
  date: string;
  fearScore: number; // 1..5
  greedScore: number; // 1..5
  stressScore: number; // 1..5
  patienceScore: number; // 1..5
  dailyReflection: string;
};

export type AuditLogEntry = {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  details: string;
};

export type AdminConfig = {
  defaultVirtualCapital: number;
  autoRefillThreshold: number;
  autoRefillEnabled: boolean;
  announcements: string[];
  auditLog: AuditLogEntry[];
};

export type PaperAccountState = {
  startingCapital: number;
  challengeId: string;
  availableCash: number;
  brokeragePlan: BrokeragePlan;
  simulateSlippage: boolean;
  slippageBps: number;
  confirmBeforeOrder: boolean;
  ignoreMarketHours: boolean;
  autoRefillEnabled: boolean;
  autoRefillThreshold: number;
  resetCount: number;
  refillHistory: RefillEvent[];
  positions: PaperPosition[];
  orders: PaperOrder[];
  journal: JournalTrade[];
  alerts: PriceAlert[];
  watchlist: string[];
  riskLimits: RiskLimitsConfig;
  notifications: AppNotification[];
  notificationPrefs: NotificationPrefs;
  completedCourseIds: string[];
  quizScores: Record<string, number>;
  psychologyLogs: PsychologyLog[];
  adminConfig: AdminConfig;
  prerequisites: {
    dematAccount: boolean;
    sebiBroker: boolean;
    linkedBank: boolean;
    kycComplete: boolean;
    derivativesIncomeProof: boolean;
  };
};

export const DEFAULT_WATCHLIST = [
  "NSE:HINDUNILVR",
  "NSE:RELIANCE",
  "NSE:HDFCBANK",
  "NSE:TCS",
  "NFO:NIFTY-FUT",
  "NFO:NIFTY-24500-CE",
  "MCX:GOLDM-FUT",
  "CDS:USDINR-FUT",
];

const VALID_CHALLENGE_CAPITALS = new Set(ACCOUNT_CHALLENGES.map((c) => c.capital));

export function createDefaultPaperState(
  startingCapital = DEFAULT_VIRTUAL_CAPITAL,
  challengeId = "standard_10l"
): PaperAccountState {
  const safeCapital = VALID_CHALLENGE_CAPITALS.has(startingCapital)
    ? startingCapital
    : DEFAULT_VIRTUAL_CAPITAL;
  const initTs = "2026-01-01T09:15:00.000Z";
  return {
    startingCapital: safeCapital,
    challengeId,
    availableCash: safeCapital,
    brokeragePlan: "ZERO_BROKERAGE",
    simulateSlippage: true,
    slippageBps: 5,
    confirmBeforeOrder: false,
    ignoreMarketHours: true,
    autoRefillEnabled: true,
    autoRefillThreshold: 25000,
    resetCount: 0,
    refillHistory: [],
    positions: [],
    orders: [],
    journal: [],
    alerts: [],
    watchlist: [...DEFAULT_WATCHLIST],
    riskLimits: {
      maxRiskPerTradePct: 2,
      maxDailyLossAmount: Math.round(safeCapital * 0.03),
      maxDrawdownPct: 10,
      maxConsecutiveLosses: 3,
      maxOpenPositions: 6,
      maxSectorExposurePct: 35,
    },
    notifications: [
      {
        id: "NOTIF-WELCOME",
        dedupeKey: "welcome",
        category: "ACADEMY",
        title: "Welcome to TradeGuru AI (100% Free)",
        message: `Your ₹${safeCapital.toLocaleString("en-IN")} virtual trading account is ready. All market execution is simulated for education.`,
        read: false,
        createdAt: initTs,
      },
    ],
    notificationPrefs: {
      priceAlerts: true,
      orderExecutions: true,
      riskWarnings: true,
      teacherFeedback: true,
      refillNotices: true,
      emailDigestEnabled: false,
    },
    completedCourseIds: [],
    quizScores: {},
    psychologyLogs: [],
    adminConfig: {
      defaultVirtualCapital: DEFAULT_VIRTUAL_CAPITAL,
      autoRefillThreshold: 25000,
      autoRefillEnabled: true,
      announcements: [
        "TradeGuru AI is 100% Free Forever — zero subscriptions, zero brokerage fees, full educational access.",
      ],
      auditLog: [
        {
          id: "AUD-INIT",
          timestamp: initTs,
          actor: "System",
          action: "ACCOUNT_INITIALIZED",
          details: `Created default ₹${safeCapital.toLocaleString("en-IN")} virtual account with immutable history preservation.`,
        },
      ],
    },
    prerequisites: {
      dematAccount: false,
      sebiBroker: false,
      linkedBank: false,
      kycComplete: false,
      derivativesIncomeProof: false,
    },
  };
}

/**
 * Deterministically recomputes verified available cash from the immutable ledger
 * (starting/challenge capital + refill events + realized journal net P&L - open position margin & entry charges).
 * Prevents client-side localStorage / browser edits from inflating virtual cash.
 */
export function recomputeVerifiedCash(state: PaperAccountState): number {
  const challenge = ACCOUNT_CHALLENGES.find((c) => c.id === state.challengeId);
  const baseCapital = challenge ? challenge.capital : DEFAULT_VIRTUAL_CAPITAL;

  // Find latest refill event (refillHistory is newest-first)
  const latestRefill = state.refillHistory.length > 0 ? state.refillHistory[0] : null;
  let cashBase = baseCapital;
  let cutoffMs = -Infinity;

  if (latestRefill && Number.isFinite(latestRefill.balanceAfter)) {
    // Cap any single refill amount to legitimate challenge/default refill bounds
    const maxAllowedAfter =
      latestRefill.mode === "CHALLENGE_SWITCH"
        ? baseCapital
        : Math.max(0, latestRefill.balanceBefore) + DEFAULT_VIRTUAL_CAPITAL;
    cashBase = Math.min(latestRefill.balanceAfter, maxAllowedAfter);
    const parsed = Date.parse(latestRefill.date);
    if (Number.isFinite(parsed)) cutoffMs = parsed;
  }

  // Sum realized net P&L from journal trades closed AFTER the latest refill
  const realizedNetPnl = state.journal.reduce((sum, trade) => {
    if (trade.id.startsWith("TRD-ROHIT-")) return sum; // Demo educational trade does not alter cash
    const closedMs = Date.parse(trade.closedAt);
    if (cutoffMs !== -Infinity && Number.isFinite(closedMs) && closedMs <= cutoffMs) {
      return sum;
    }
    return sum + (Number.isFinite(trade.netPnl) ? trade.netPnl : 0);
  }, 0);

  // Subtract margin + entry charges locked in currently open positions
  const lockedInPositions = state.positions.reduce((sum, pos) => {
    const m = Number.isFinite(pos.marginBlocked) ? Math.max(0, pos.marginBlocked) : 0;
    const c = Number.isFinite(pos.entryCharges) ? Math.max(0, pos.entryCharges) : 0;
    return sum + m + c;
  }, 0);

  return round2(Math.max(0, cashBase + realizedNetPnl - lockedInPositions));
}

/**
 * Reconciles account cash against the immutable ledger and migrates legacy instrument IDs (e.g. TATAMOTORS -> TMPV).
 */
export function reconcileAccountState(state: PaperAccountState): PaperAccountState {
  const challenge = ACCOUNT_CHALLENGES.find((c) => c.id === state.challengeId);
  const safeStartingCapital = challenge ? challenge.capital : DEFAULT_VIRTUAL_CAPITAL;
  const verifiedCash = recomputeVerifiedCash({ ...state, startingCapital: safeStartingCapital });

  const normalizedWatchlist = Array.from(
    new Set(state.watchlist.map((id) => normalizeInstrumentId(id)))
  );
  const normalizedPositions = state.positions.map((pos) => {
    const nid = normalizeInstrumentId(pos.instrumentId);
    if (nid === pos.instrumentId) return pos;
    const inst = getInstrumentById(nid);
    return { ...pos, instrumentId: nid, symbol: inst.symbol };
  });

  return {
    ...state,
    startingCapital: safeStartingCapital,
    availableCash: verifiedCash,
    watchlist: normalizedWatchlist,
    positions: normalizedPositions,
  };
}

export function getStorageKey(userEmail?: string): string {
  return `tradeguru_ai_v3_${userEmail ? userEmail.toLowerCase() : "guest"}`;
}

export function loadPaperState(userEmail?: string): PaperAccountState {
  if (typeof window === "undefined") return createDefaultPaperState();
  try {
    const raw = window.localStorage.getItem(getStorageKey(userEmail));
    if (!raw) return createDefaultPaperState();
    const parsed = JSON.parse(raw) as Partial<PaperAccountState>;
    const defaults = createDefaultPaperState(parsed.startingCapital ?? DEFAULT_VIRTUAL_CAPITAL, parsed.challengeId);
    const merged: PaperAccountState = {
      ...defaults,
      ...parsed,
      riskLimits: { ...defaults.riskLimits, ...(parsed.riskLimits ?? {}) },
      notificationPrefs: { ...defaults.notificationPrefs, ...(parsed.notificationPrefs ?? {}) },
      adminConfig: { ...defaults.adminConfig, ...(parsed.adminConfig ?? {}) },
      prerequisites: { ...defaults.prerequisites, ...(parsed.prerequisites ?? {}) },
    };
    return reconcileAccountState(merged);
  } catch {
    return createDefaultPaperState();
  }
}

export function savePaperState(state: PaperAccountState, userEmail?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(userEmail), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function pushNotification(
  state: PaperAccountState,
  notif: Omit<AppNotification, "id" | "read" | "createdAt">
): PaperAccountState {
  if (
    notif.dedupeKey &&
    state.notifications.some(
      (n) => n.dedupeKey === notif.dedupeKey && Date.now() - Date.parse(n.createdAt) < 120000
    )
  ) {
    return state;
  }
  const entry: AppNotification = {
    ...notif,
    id: `NTF-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
    read: false,
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    notifications: [entry, ...state.notifications].slice(0, 80),
  };
}

/**
 * Safely refills virtual capital by ₹10,00,000 (or custom challenge amount) while
 * PRESERVING ALL historical trades, reports, AI Teacher feedback, and previous stats!
 */
export function performSafeAccountRefill(
  state: PaperAccountState,
  quotes: Record<string, LiveQuote>,
  params: { mode: RefillEvent["mode"]; reason: string; addAmount?: number; challengeId?: string }
): PaperAccountState {
  let next = state;
  const closedPositionsCount = next.positions.length;
  const cancelledOrdersCount = next.orders.filter(
    (o) => o.status === "PENDING" || o.status === "PARTIALLY_FILLED"
  ).length;

  // 1. Safely liquidate open positions at current LTP into preserved journal
  for (const pos of [...next.positions]) {
    const ltp = quotes[pos.instrumentId]?.last ?? pos.entryPrice;
    next = closePaperPosition(next, pos.id, ltp, "AUTO_REFILL_LIQUIDATION").state;
  }

  // 2. Cancel all pending/partial orders
  next = {
    ...next,
    orders: next.orders.map((o) =>
      o.status === "PENDING" || o.status === "PARTIALLY_FILLED"
        ? { ...o, status: "CANCELLED" as const }
        : o
    ),
  };

  const addAmount = params.addAmount ?? DEFAULT_VIRTUAL_CAPITAL;
  const balanceBefore = round2(next.availableCash);
  const balanceAfter =
    params.mode === "CHALLENGE_SWITCH" ? addAmount : round2(Math.max(0, balanceBefore) + addAmount);
  const now = new Date().toISOString();

  const refillEvent: RefillEvent = {
    id: `RFL-${Date.now().toString(36).toUpperCase()}`,
    date: now,
    mode: params.mode,
    reason: params.reason,
    balanceBefore,
    amountAdded: addAmount,
    balanceAfter,
    closedPositionsCount,
    cancelledOrdersCount,
  };

  const auditEntry: AuditLogEntry = {
    id: `AUD-${Date.now().toString(36).toUpperCase()}`,
    timestamp: now,
    actor: params.mode === "AUTO" ? "Auto-Refill Engine" : "Trader",
    action: `VIRTUAL_CAPITAL_${params.mode}`,
    details: `${params.reason} | Added ₹${addAmount.toLocaleString("en-IN")} | Preserved ${next.journal.length} historical trades.`,
  };

  next = {
    ...next,
    availableCash: balanceAfter,
    startingCapital: params.mode === "CHALLENGE_SWITCH" ? addAmount : next.startingCapital,
    challengeId: params.challengeId ?? next.challengeId,
    resetCount: next.resetCount + 1,
    refillHistory: [refillEvent, ...next.refillHistory],
    adminConfig: {
      ...next.adminConfig,
      auditLog: [auditEntry, ...next.adminConfig.auditLog].slice(0, 150),
    },
  };

  return pushNotification(next, {
    category: "REFILL",
    title: params.mode === "AUTO" ? "Automatic Virtual Capital Refill" : "Virtual Account Refilled",
    message: `Added ₹${addAmount.toLocaleString("en-IN")} (New cash ₹${balanceAfter.toLocaleString("en-IN")}). All ${next.journal.length} historical trades & AI Teacher records preserved.`,
  });
}

export function computeRequiredMargin(
  instrument: PaperInstrument,
  product: ProductType,
  side: OrderSide,
  price: number,
  quantity: number
): number {
  const notional = price * quantity;
  if (instrument.segment === "NSE_OPTIONS") {
    return side === "BUY" ? round2(notional) : round2(Math.max(notional * 4.5, 45000));
  }
  if (
    product === "DELIVERY" &&
    (instrument.segment === "NSE_EQUITY" ||
      instrument.segment === "BSE_EQUITY" ||
      instrument.segment === "ETF_GSEC")
  ) {
    return round2(notional);
  }
  return round2(notional * (instrument.marginPercent / 100));
}

export function computePositionPnl(position: PaperPosition, currentPrice: number): number {
  const diff = position.side === "BUY" ? currentPrice - position.entryPrice : position.entryPrice - currentPrice;
  return round2(diff * position.quantity);
}

/**
 * Finds all matching opposite-side positions for netting (exact product first, then any BUY position for SELL).
 */
function findMatchingOppositePositions(
  positions: PaperPosition[],
  instrumentId: string,
  side: OrderSide,
  product: ProductType
): PaperPosition[] {
  const oppositeSide: OrderSide = side === "BUY" ? "SELL" : "BUY";
  const exact = positions.filter(
    (p) => p.instrumentId === instrumentId && p.side === oppositeSide && p.product === product
  );
  if (side === "SELL") {
    const others = positions.filter(
      (p) => p.instrumentId === instrumentId && p.side === "BUY" && p.product !== product
    );
    return [...exact, ...others];
  }
  return exact;
}

/**
 * Validates that Stop-Loss and Target prices are on the correct side of the reference price.
 */
export function validateStopLossAndTarget(
  side: OrderSide,
  refPrice: number,
  stopLossPrice?: number,
  targetPrice?: number
): string | null {
  if (stopLossPrice !== undefined) {
    if (!Number.isFinite(stopLossPrice) || stopLossPrice <= 0) {
      return "Stop-Loss price must be a positive number.";
    }
    if (side === "BUY" && stopLossPrice >= refPrice) {
      return `Invalid Stop-Loss: For a BUY order at ₹${refPrice.toFixed(2)}, Stop-Loss (₹${stopLossPrice.toFixed(2)}) must be strictly below the entry price.`;
    }
    if (side === "SELL" && stopLossPrice <= refPrice) {
      return `Invalid Stop-Loss: For a SELL order at ₹${refPrice.toFixed(2)}, Stop-Loss (₹${stopLossPrice.toFixed(2)}) must be strictly above the entry price.`;
    }
  }
  if (targetPrice !== undefined) {
    if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
      return "Target price must be a positive number.";
    }
    if (side === "BUY" && targetPrice <= refPrice) {
      return `Invalid Target: For a BUY order at ₹${refPrice.toFixed(2)}, Target (₹${targetPrice.toFixed(2)}) must be strictly above the entry price.`;
    }
    if (side === "SELL" && targetPrice >= refPrice) {
      return `Invalid Target: For a SELL order at ₹${refPrice.toFixed(2)}, Target (₹${targetPrice.toFixed(2)}) must be strictly below the entry price.`;
    }
  }
  return null;
}

export type PlaceOrderInput = {
  instrumentId: string;
  side: OrderSide;
  orderType: OrderType;
  product: ProductType;
  tif: TimeInForce;
  lots: number;
  limitPrice?: number;
  autoLimitOffsetPct?: number;
  autoLimitWaitMinutes?: number;
  triggerPrice?: number;
  stopLossPrice?: number;
  targetPrice?: number;
  strategy: StrategyTag;
  emotion: EmotionTag;
  confidenceLevel?: number;
  regime: MarketRegime;
  rationale: string;
};

export function placePaperOrder(
  state: PaperAccountState,
  input: PlaceOrderInput,
  quote: LiveQuote,
  now: Date = new Date()
): { state: PaperAccountState; message: string; ok: boolean } {
  const instrument = getInstrumentById(input.instrumentId);

  // Enforce Indian market trading hours (IST) unless Practice 24x7 Mode is enabled
  if (!state.ignoreMarketHours && !isIndianMarketOpen(instrument.segment, now)) {
    const hoursMsg = getMarketHoursLabel(instrument.segment);
    return {
      state,
      ok: false,
      message: `Market is closed (${hoursMsg}). Orders cannot be placed or filled outside trading hours.`,
    };
  }

  const lots = Math.max(1, Math.floor(input.lots));
  const quantity = lots * instrument.lotSize;

  if (input.orderType === "COVER" && !input.stopLossPrice) {
    return { state, ok: false, message: "Cover orders require a Stop-Loss price." };
  }
  if (input.orderType === "BRACKET" && (!input.stopLossPrice || !input.targetPrice)) {
    return { state, ok: false, message: "Bracket orders require both Stop-Loss and Target prices." };
  }
  if ((input.orderType === "LIMIT" || input.orderType === "SL") && (!input.limitPrice || input.limitPrice <= 0)) {
    return { state, ok: false, message: "Enter a valid Limit price." };
  }
  if ((input.orderType === "SL" || input.orderType === "SL-M") && (!input.triggerPrice || input.triggerPrice <= 0)) {
    return { state, ok: false, message: "Enter a valid Trigger price." };
  }

  const computedAutoLimitPrice =
    input.orderType === "AUTO-LIMIT"
      ? roundToTick(
          quote.last *
            (1 + ((input.side === "BUY" ? -1 : 1) * Math.max(0.1, input.autoLimitOffsetPct ?? 1)) / 100),
          instrument.tickSize
        )
      : undefined;

  const refPrice =
    input.orderType === "AUTO-LIMIT" && computedAutoLimitPrice
      ? computedAutoLimitPrice
      : input.orderType === "MARKET" || input.orderType === "BRACKET" || input.orderType === "COVER"
        ? input.side === "BUY"
          ? quote.ask
          : quote.bid
        : input.limitPrice ?? input.triggerPrice ?? quote.last;

  // Validate Stop-Loss & Target are on the correct side of the reference price
  const slTargetErr = validateStopLossAndTarget(
    input.side,
    refPrice,
    input.stopLossPrice,
    input.targetPrice
  );
  if (slTargetErr) {
    return { state, ok: false, message: slTargetErr };
  }

  // Find all existing opposite-side positions for the same instrument
  const matchingOpposite = findMatchingOppositePositions(
    state.positions,
    instrument.id,
    input.side,
    input.product
  );
  const totalOwnedOppositeQty = matchingOpposite.reduce((s, p) => s + p.quantity, 0);

  if (
    input.side === "SELL" &&
    input.product === "DELIVERY" &&
    (instrument.segment === "NSE_EQUITY" ||
      instrument.segment === "BSE_EQUITY" ||
      instrument.segment === "ETF_GSEC")
  ) {
    if (totalOwnedOppositeQty <= 0) {
      return {
        state,
        ok: false,
        message: "Short selling is allowed in Intraday (MIS) or F&O, not Delivery (CNC).",
      };
    }
    if (quantity > totalOwnedOppositeQty) {
      return {
        state,
        ok: false,
        message: `You only own ${totalOwnedOppositeQty} ${instrument.symbol}. Reduce sell quantity to ${totalOwnedOppositeQty} or less.`,
      };
    }
  }

  // Margin is only required for the net NEW exposure beyond closing existing opposite positions
  const excessOpenQty = Math.max(0, quantity - totalOwnedOppositeQty);
  const requiredMargin =
    excessOpenQty > 0
      ? computeRequiredMargin(instrument, input.product, input.side, refPrice, excessOpenQty)
      : 0;
  const estCharges = calculateIndianCharges({
    segment: instrument.segment,
    product: input.product,
    side: input.side,
    price: refPrice,
    quantity,
    brokeragePlan: state.brokeragePlan,
  }).totalCharges;

  const isPureClose = excessOpenQty === 0;
  if (!isPureClose && requiredMargin + estCharges > state.availableCash) {
    const rejectedState = pushNotification(state, {
      category: "ORDER",
      title: "Order Rejected — Insufficient Virtual Margin",
      message: `Need ₹${(requiredMargin + estCharges).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} for ${excessOpenQty} ${instrument.symbol}, available ₹${state.availableCash.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
    });
    return {
      state: rejectedState,
      ok: false,
      message: `Insufficient virtual cash. Need ₹${(requiredMargin + estCharges).toLocaleString("en-IN")} (margin + charges), available ₹${state.availableCash.toLocaleString("en-IN")}.`,
    };
  }

  const nowIso = now.toISOString();
  const orderId = `ORD-${now.getTime().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;

  const isMarketableLimit =
    input.orderType === "LIMIT" &&
    input.limitPrice !== undefined &&
    ((input.side === "BUY" && input.limitPrice >= quote.ask) ||
      (input.side === "SELL" && input.limitPrice <= quote.bid));

  const shouldFillNow =
    input.orderType === "MARKET" ||
    input.orderType === "BRACKET" ||
    input.orderType === "COVER" ||
    isMarketableLimit;

  if (!shouldFillNow) {
    const autoExpiresAt =
      input.orderType === "AUTO-LIMIT"
        ? new Date(now.getTime() + Math.max(1, input.autoLimitWaitMinutes ?? 10) * 60000).toISOString()
        : input.tif === "DAY"
          ? getMarketCloseIso(instrument.segment, now)
          : undefined;

    const pendingOrder: PaperOrder = {
      id: orderId,
      instrumentId: instrument.id,
      symbol: instrument.symbol,
      exchange: instrument.exchange,
      side: input.side,
      orderType: input.orderType,
      product: input.product,
      tif: input.tif,
      quantity,
      filledQuantity: 0,
      lots,
      limitPrice: input.orderType === "AUTO-LIMIT" ? computedAutoLimitPrice : input.limitPrice,
      triggerPrice: input.triggerPrice,
      stopLossPrice: input.stopLossPrice,
      targetPrice: input.targetPrice,
      slippageAmount: 0,
      charges: estCharges,
      status: "PENDING",
      strategy: input.strategy,
      emotion: input.emotion,
      confidenceLevel: input.confidenceLevel ?? 3,
      regime: input.regime,
      rationale: input.rationale.trim() || `${input.strategy} ${input.orderType} order`,
      expiresAt: autoExpiresAt,
      createdAt: nowIso,
    };

    const next = pushNotification(
      { ...state, orders: [pendingOrder, ...state.orders] },
      {
        category: "ORDER",
        title: `Pending ${input.orderType} Placed`,
        message: `${input.side} ${quantity} ${instrument.symbol} @ ₹${pendingOrder.limitPrice ?? pendingOrder.triggerPrice}`,
      }
    );

    return {
      state: next,
      ok: true,
      message: `${input.orderType} ${input.side} order queued for ${quantity} ${instrument.symbol} (${input.tif}).`,
    };
  }

  // Realistic Partial Fill simulation for large orders (>= 250 shares or >= 5 lots)
  const shouldPartialFill =
    !isPureClose &&
    totalOwnedOppositeQty === 0 &&
    ((instrument.lotSize === 1 && quantity >= 250) || (instrument.lotSize > 1 && lots >= 5));
  const fillQty = shouldPartialFill
    ? Math.max(instrument.lotSize, Math.floor((quantity * 0.6) / instrument.lotSize) * instrument.lotSize)
    : quantity;

  const baseFillPrice =
    isMarketableLimit && input.limitPrice
      ? input.side === "BUY"
        ? Math.min(input.limitPrice, quote.ask)
        : Math.max(input.limitPrice, quote.bid)
      : refPrice;

  const slipFactor = state.simulateSlippage ? state.slippageBps / 10000 : 0;
  const slippagePerUnit =
    input.orderType === "LIMIT" ? 0 : baseFillPrice * slipFactor * (input.side === "BUY" ? 1 : -1);
  const fillPrice = roundToTick(baseFillPrice + slippagePerUnit, instrument.tickSize);
  const slippageAmount = round2(Math.abs(fillPrice - baseFillPrice) * fillQty);

  return applyFillToAccount(state, {
    orderId,
    instrument,
    side: input.side,
    orderType: input.orderType,
    product: input.product,
    tif: input.tif,
    totalQuantity: quantity,
    fillQuantity: fillQty,
    lots,
    limitPrice: input.limitPrice ?? fillPrice,
    triggerPrice: input.triggerPrice,
    stopLossPrice: input.stopLossPrice,
    targetPrice: input.targetPrice,
    fillPrice,
    slippageAmount,
    strategy: input.strategy,
    emotion: input.emotion,
    confidenceLevel: input.confidenceLevel ?? 3,
    regime: input.regime,
    rationale: input.rationale.trim() || `${input.strategy} entry`,
    nowIso,
    existingOrderId: undefined,
  });
}

type ApplyFillParams = {
  orderId: string;
  instrument: PaperInstrument;
  side: OrderSide;
  orderType: OrderType;
  product: ProductType;
  tif: TimeInForce;
  totalQuantity: number;
  fillQuantity: number;
  lots: number;
  limitPrice?: number;
  triggerPrice?: number;
  stopLossPrice?: number;
  targetPrice?: number;
  fillPrice: number;
  slippageAmount: number;
  strategy: StrategyTag;
  emotion: EmotionTag;
  confidenceLevel: number;
  regime: MarketRegime;
  rationale: string;
  nowIso: string;
  existingOrderId?: string;
};

/**
 * Unified fill processor used by BOTH immediate orders and triggered PENDING / PARTIALLY_FILLED orders.
 * 1. Nets against existing opposite-side positions first (releasing margin & realizing P&L).
 * 2. If fillQuantity exceeds held opposite quantity, opens a new position for the excess (never silently drops shares).
 * 3. Rejects cleanly with a clear reason if cash is insufficient for the new exposure or if CNC delivery short-sell is attempted.
 */
function applyFillToAccount(
  state: PaperAccountState,
  params: ApplyFillParams
): { state: PaperAccountState; message: string; ok: boolean } {
  const {
    orderId,
    instrument,
    side,
    orderType,
    product,
    tif,
    totalQuantity,
    fillQuantity,
    lots,
    limitPrice,
    triggerPrice,
    stopLossPrice,
    targetPrice,
    fillPrice,
    slippageAmount,
    strategy,
    emotion,
    confidenceLevel,
    regime,
    rationale,
    nowIso,
    existingOrderId,
  } = params;

  const matchingOpposite = findMatchingOppositePositions(state.positions, instrument.id, side, product);
  const totalOppositeQty = matchingOpposite.reduce((s, p) => s + p.quantity, 0);
  const closeTotalQty = Math.min(fillQuantity, totalOppositeQty);
  const openExcessQty = fillQuantity - closeTotalQty;

  // Guard: Delivery (CNC) SELL can never open a short position even if holdings changed while pending
  if (
    openExcessQty > 0 &&
    side === "SELL" &&
    product === "DELIVERY" &&
    (instrument.segment === "NSE_EQUITY" ||
      instrument.segment === "BSE_EQUITY" ||
      instrument.segment === "ETF_GSEC")
  ) {
    const reason = `Insufficient holdings for CNC SELL: trying to sell ${fillQuantity} ${instrument.symbol}, only hold ${totalOppositeQty}.`;
    const rejectedState = pushNotification(
      {
        ...state,
        orders: existingOrderId
          ? state.orders.map((o) =>
              o.id === existingOrderId
                ? { ...o, status: "REJECTED" as const, rejectionReason: reason }
                : o
            )
          : state.orders,
      },
      {
        category: "ORDER",
        title: "Pending Order Rejected — Insufficient Holdings",
        message: reason,
      }
    );
    return { state: rejectedState, ok: false, message: reason };
  }

  // Step 1: Close opposite-side positions FIFO up to closeTotalQty
  let remainingToClose = closeTotalQty;
  let cashAfterClose = state.availableCash;
  let totalRealizedNetPnl = 0;
  let totalCloseCharges = 0;
  const newJournalEntries: JournalTrade[] = [];
  const positionUpdates = new Map<string, PaperPosition | null>();

  for (const targetPos of matchingOpposite) {
    if (remainingToClose <= 0) break;
    const closeQty = Math.min(remainingToClose, targetPos.quantity);
    const ratio = closeQty / targetPos.quantity;
    const releasedMargin = round2(targetPos.marginBlocked * ratio);
    const allocatedEntryCharges = round2(targetPos.entryCharges * ratio);
    const exitCharges = calculateIndianCharges({
      segment: instrument.segment,
      product: targetPos.product,
      side,
      price: fillPrice,
      quantity: closeQty,
      brokeragePlan: state.brokeragePlan,
    }).totalCharges;
    const grossPnl = round2(
      (targetPos.side === "BUY" ? fillPrice - targetPos.entryPrice : targetPos.entryPrice - fillPrice) * closeQty
    );
    const totalRoundTripCharges = round2(allocatedEntryCharges + exitCharges);
    const netPnl = round2(grossPnl - totalRoundTripCharges);
    const posRemainingQty = targetPos.quantity - closeQty;

    cashAfterClose = round2(cashAfterClose + releasedMargin + grossPnl - exitCharges);
    totalRealizedNetPnl = round2(totalRealizedNetPnl + netPnl);
    totalCloseCharges = round2(totalCloseCharges + exitCharges);
    remainingToClose -= closeQty;

    newJournalEntries.push({
      id: `TRD-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
      instrumentId: targetPos.instrumentId,
      symbol: targetPos.symbol,
      exchange: targetPos.exchange,
      segment: targetPos.segment,
      side: targetPos.side,
      product: targetPos.product,
      quantity: closeQty,
      entryPrice: targetPos.entryPrice,
      exitPrice: fillPrice,
      plannedStopLoss: targetPos.stopLossPrice,
      plannedTarget: targetPos.targetPrice,
      grossPnl,
      charges: totalRoundTripCharges,
      netPnl,
      exitReason: "MANUAL",
      followedStopLoss: true,
      strategy: targetPos.strategy,
      emotion: targetPos.emotion,
      confidenceLevel: targetPos.confidenceLevel,
      regime,
      rationale: targetPos.rationale,
      exitReasoning:
        posRemainingQty > 0
          ? `Partial exit (${closeQty} of ${targetPos.quantity})`
          : existingOrderId
            ? `Pending ${orderType} exit filled`
            : "Manual exit via Trade Terminal",
      reflection: "",
      openedAt: targetPos.openedAt,
      closedAt: nowIso,
    });

    if (posRemainingQty <= 0) {
      positionUpdates.set(targetPos.id, null);
    } else {
      positionUpdates.set(targetPos.id, {
        ...targetPos,
        quantity: posRemainingQty,
        lots: Math.max(1, Math.round(posRemainingQty / instrument.lotSize)),
        marginBlocked: round2(targetPos.marginBlocked - releasedMargin),
        entryCharges: round2(targetPos.entryCharges - allocatedEntryCharges),
      });
    }
  }

  // Step 2: Check margin & open new position for any excess quantity (e.g., own 10, sell 15 -> close 10 + open short 5)
  let openMarginBlocked = 0;
  let openCharges = 0;
  let newOpenPosition: PaperPosition | null = null;

  if (openExcessQty > 0) {
    openMarginBlocked = computeRequiredMargin(instrument, product, side, fillPrice, openExcessQty);
    openCharges = calculateIndianCharges({
      segment: instrument.segment,
      product,
      side,
      price: fillPrice,
      quantity: openExcessQty,
      brokeragePlan: state.brokeragePlan,
    }).totalCharges;

    if (openMarginBlocked + openCharges > cashAfterClose) {
      const needed = round2(openMarginBlocked + openCharges);
      const reason = `Insufficient virtual cash to fill ${side} ${openExcessQty} ${instrument.symbol}: need ₹${needed.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, available ₹${cashAfterClose.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`;
      const rejectedState = pushNotification(
        {
          ...state,
          orders: existingOrderId
            ? state.orders.map((o) =>
                o.id === existingOrderId
                  ? { ...o, status: "REJECTED" as const, rejectionReason: reason }
                  : o
              )
            : state.orders,
        },
        {
          category: "ORDER",
          title: "Order Rejected — Insufficient Virtual Cash",
          message: reason,
        }
      );
      return { state: rejectedState, ok: false, message: reason };
    }

    newOpenPosition = {
      id: `POS-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
      instrumentId: instrument.id,
      symbol: instrument.symbol,
      exchange: instrument.exchange,
      segment: instrument.segment,
      side,
      product,
      quantity: openExcessQty,
      lots: Math.max(1, Math.round(openExcessQty / instrument.lotSize)),
      entryPrice: fillPrice,
      stopLossPrice,
      targetPrice,
      marginBlocked: openMarginBlocked,
      entryCharges: openCharges,
      strategy,
      emotion,
      confidenceLevel,
      regime,
      rationale: closeTotalQty > 0 ? `${rationale} (Reversal excess)` : rationale,
      openedAt: nowIso,
    };
  }

  const finalCash = round2(cashAfterClose - openMarginBlocked - openCharges);
  const totalOrderCharges = round2(totalCloseCharges + openCharges);
  const isPartial = fillQuantity < totalQuantity;

  const updatedPositions: PaperPosition[] = [];
  if (newOpenPosition) updatedPositions.push(newOpenPosition);
  for (const pos of state.positions) {
    if (positionUpdates.has(pos.id)) {
      const updated = positionUpdates.get(pos.id);
      if (updated) updatedPositions.push(updated);
    } else {
      updatedPositions.push(pos);
    }
  }

  const updatedOrders: PaperOrder[] = existingOrderId
    ? state.orders.map((item) =>
        item.id === existingOrderId
          ? {
              ...item,
              status: isPartial ? ("PARTIALLY_FILLED" as const) : ("FILLED" as const),
              filledQuantity: item.filledQuantity + fillQuantity,
              filledPrice: fillPrice,
              charges: round2(totalOrderCharges),
              filledAt: nowIso,
            }
          : item
      )
    : [
        {
          id: orderId,
          instrumentId: instrument.id,
          symbol: instrument.symbol,
          exchange: instrument.exchange,
          side,
          orderType,
          product,
          tif,
          quantity: totalQuantity,
          filledQuantity: fillQuantity,
          lots,
          limitPrice: limitPrice ?? fillPrice,
          triggerPrice,
          stopLossPrice,
          targetPrice,
          filledPrice: fillPrice,
          slippageAmount,
          charges: totalOrderCharges,
          status: isPartial ? "PARTIALLY_FILLED" : "FILLED",
          strategy,
          emotion,
          confidenceLevel,
          regime,
          rationale,
          createdAt: nowIso,
          filledAt: nowIso,
        },
        ...state.orders,
      ];

  let next: PaperAccountState = {
    ...state,
    availableCash: finalCash,
    positions: updatedPositions,
    orders: updatedOrders,
    journal: [...newJournalEntries, ...state.journal],
  };

  const fmtPrice = fillPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtCharges = totalOrderCharges.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtNet = `${totalRealizedNetPnl >= 0 ? "+" : "-"}₹${Math.abs(totalRealizedNetPnl).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  let title: string;
  let msg: string;
  if (closeTotalQty > 0 && openExcessQty > 0) {
    title = "Position Reversed";
    msg = `Closed ${closeTotalQty} ${instrument.symbol} (Net P&L ${fmtNet}) & opened ${side} ${openExcessQty} ${instrument.symbol} @ ₹${fmtPrice} (Charges ₹${fmtCharges}).`;
  } else if (closeTotalQty > 0) {
    const anyPartialRemaining = Array.from(positionUpdates.values()).some((v) => v !== null);
    title = anyPartialRemaining ? "Partial Position Closed" : "Position Closed";
    msg = `${side} ${closeTotalQty} ${instrument.symbol} @ ₹${fmtPrice} · Net P&L ${fmtNet} (Charges ₹${fmtCharges}).`;
  } else if (isPartial) {
    title = "Partial Order Execution";
    msg = `Partially filled ${fillQuantity}/${totalQuantity} ${instrument.symbol} @ ₹${fmtPrice}. Remaining ${totalQuantity - fillQuantity} working in book.`;
  } else {
    title = existingOrderId ? `Pending ${orderType} Filled` : "Simulated Order Executed";
    msg = `Filled ${side} ${fillQuantity} ${instrument.symbol} @ ₹${fmtPrice} (Charges ₹${fmtCharges}).`;
  }

  next = pushNotification(next, { category: "ORDER", title, message: msg });
  return { state: next, ok: true, message: msg };
}

export function closePaperPosition(
  state: PaperAccountState,
  positionId: string,
  exitPrice: number,
  exitReason: JournalTrade["exitReason"] = "MANUAL"
): { state: PaperAccountState; trade?: JournalTrade } {
  const pos = state.positions.find((p) => p.id === positionId);
  if (!pos) return { state };

  const instrument = getInstrumentById(pos.instrumentId);
  const exitSide: OrderSide = pos.side === "BUY" ? "SELL" : "BUY";
  const exitCharges = calculateIndianCharges({
    segment: instrument.segment,
    product: pos.product,
    side: exitSide,
    price: exitPrice,
    quantity: pos.quantity,
    brokeragePlan: state.brokeragePlan,
  }).totalCharges;

  const grossPnl = computePositionPnl(pos, exitPrice);
  const totalCharges = round2(pos.entryCharges + exitCharges);
  const netPnl = round2(grossPnl - totalCharges);
  const now = new Date().toISOString();

  const followedStopLoss =
    pos.stopLossPrice === undefined
      ? false
      : pos.side === "BUY"
        ? exitPrice >= pos.stopLossPrice * 0.992
        : exitPrice <= pos.stopLossPrice * 1.008;

  const journalEntry: JournalTrade = {
    id: `TRD-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
    instrumentId: pos.instrumentId,
    symbol: pos.symbol,
    exchange: pos.exchange,
    segment: pos.segment,
    side: pos.side,
    product: pos.product,
    quantity: pos.quantity,
    entryPrice: pos.entryPrice,
    exitPrice,
    plannedStopLoss: pos.stopLossPrice,
    plannedTarget: pos.targetPrice,
    grossPnl,
    charges: totalCharges,
    netPnl,
    exitReason,
    followedStopLoss,
    strategy: pos.strategy,
    emotion: pos.emotion,
    confidenceLevel: pos.confidenceLevel,
    regime: pos.regime,
    rationale: pos.rationale,
    exitReasoning: exitReason === "MANUAL" ? "Manual square-off" : exitReason.replaceAll("_", " "),
    reflection: "",
    openedAt: pos.openedAt,
    closedAt: now,
  };

  const exitOrder: PaperOrder = {
    id: `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
    instrumentId: pos.instrumentId,
    symbol: pos.symbol,
    exchange: pos.exchange,
    side: exitSide,
    orderType: "MARKET",
    product: pos.product,
    tif: "DAY",
    quantity: pos.quantity,
    filledQuantity: pos.quantity,
    lots: pos.lots,
    filledPrice: exitPrice,
    slippageAmount: 0,
    charges: exitCharges,
    status: "FILLED",
    strategy: pos.strategy,
    emotion: pos.emotion,
    confidenceLevel: pos.confidenceLevel,
    regime: pos.regime,
    rationale: `Exit (${exitReason.replaceAll("_", " ")})`,
    createdAt: now,
    filledAt: now,
  };

  const nextCash = round2(state.availableCash + pos.marginBlocked + grossPnl - exitCharges);

  let next: PaperAccountState = {
    ...state,
    availableCash: nextCash,
    positions: state.positions.filter((p) => p.id !== positionId),
    orders: [exitOrder, ...state.orders],
    journal: [journalEntry, ...state.journal],
  };

  if (exitReason === "TARGET_HIT" || exitReason === "STOP_LOSS_HIT" || exitReason === "AUTO_SQUARE_OFF") {
    const title =
      exitReason === "TARGET_HIT"
        ? "Target Reached"
        : exitReason === "STOP_LOSS_HIT"
          ? "Stop-Loss Triggered"
          : "Intraday Auto Square-Off";
    next = pushNotification(next, {
      category: "ORDER",
      title,
      message: `${pos.symbol} closed @ ₹${exitPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · Net P&L: ${netPnl >= 0 ? "+" : ""}₹${netPnl.toFixed(2)}`,
    });
  }

  return { state: next, trade: journalEntry };
}

export function processMarketTickOnAccount(
  state: PaperAccountState,
  quotes: Record<string, LiveQuote>,
  now: Date = new Date()
): { state: PaperAccountState; notifications: string[] } {
  let next = state;
  const notifications: string[] = [];
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  // 1. Auto-square-off Intraday (MIS) positions at/after 3:20 PM IST or from prior trading days
  for (const pos of [...next.positions]) {
    if (pos.product !== "INTRADAY") continue;
    if (next.ignoreMarketHours) continue;
    if (!isIntradaySquareOffDue(pos.openedAt, pos.segment, now)) continue;
    const q = quotes[pos.instrumentId];
    const exitPrice = q ? (pos.side === "BUY" ? q.bid : q.ask) : pos.entryPrice;
    const res = closePaperPosition(next, pos.id, exitPrice, "AUTO_SQUARE_OFF");
    next = res.state;
    notifications.push(
      `Intraday auto square-off: Closed ${pos.symbol} @ ₹${exitPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Net ₹${res.trade?.netPnl})`
    );
  }

  // 2. Check open positions for SL / Target triggers (only while market is open; fill at actual market price on gaps)
  for (const pos of [...next.positions]) {
    const q = quotes[pos.instrumentId];
    if (!q) continue;
    if (!next.ignoreMarketHours && !isIndianMarketOpen(pos.segment, now)) continue;

    if (pos.side === "BUY") {
      if (pos.targetPrice !== undefined && q.bid >= pos.targetPrice) {
        const execPrice = Math.max(pos.targetPrice, q.bid);
        const res = closePaperPosition(next, pos.id, execPrice, "TARGET_HIT");
        next = res.state;
        notifications.push(
          `Target hit: Closed ${pos.symbol} @ ₹${execPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Net ₹${res.trade?.netPnl})`
        );
      } else if (pos.stopLossPrice !== undefined && q.bid <= pos.stopLossPrice) {
        // Realistic market stop-loss fill: executes at current bid (honors gap-down below stop price)
        const execPrice = q.bid;
        const res = closePaperPosition(next, pos.id, execPrice, "STOP_LOSS_HIT");
        next = res.state;
        notifications.push(
          `Stop-loss triggered: Closed ${pos.symbol} @ ₹${execPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Net ₹${res.trade?.netPnl})`
        );
      }
    } else {
      if (pos.targetPrice !== undefined && q.ask <= pos.targetPrice) {
        const execPrice = Math.min(pos.targetPrice, q.ask);
        const res = closePaperPosition(next, pos.id, execPrice, "TARGET_HIT");
        next = res.state;
        notifications.push(
          `Target hit: Covered ${pos.symbol} @ ₹${execPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Net ₹${res.trade?.netPnl})`
        );
      } else if (pos.stopLossPrice !== undefined && q.ask >= pos.stopLossPrice) {
        // Realistic market stop-loss fill: executes at current ask (honors gap-up above stop price)
        const execPrice = q.ask;
        const res = closePaperPosition(next, pos.id, execPrice, "STOP_LOSS_HIT");
        next = res.state;
        notifications.push(
          `Stop-loss triggered: Covered ${pos.symbol} @ ₹${execPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Net ₹${res.trade?.netPnl})`
        );
      }
    }
  }

  // 3. Expire DAY / Auto-Limit orders and process PARTIALLY_FILLED & PENDING orders
  for (const ord of [...next.orders]) {
    if (ord.status !== "PENDING" && ord.status !== "PARTIALLY_FILLED") continue;

    const inst = getInstrumentById(ord.instrumentId);

    // Expire AUTO-LIMIT wait window or DAY orders past market close / prior day
    const expiredByTimestamp = Boolean(ord.expiresAt && nowMs > Date.parse(ord.expiresAt));
    const expiredByDayRule = !next.ignoreMarketHours && ord.tif === "DAY" && isDayOrderExpired(ord.createdAt, inst.segment, now);
    if (expiredByTimestamp || expiredByDayRule) {
      next = {
        ...next,
        orders: next.orders.map((item) => (item.id === ord.id ? { ...item, status: "EXPIRED" as const } : item)),
      };
      const label = ord.orderType === "AUTO-LIMIT" ? "Auto-Limit" : "DAY";
      const msg = `${label} order expired: ${ord.side} ${ord.quantity} ${ord.symbol} cancelled at session end.`;
      next = pushNotification(next, { category: "ORDER", title: `${label} Order Expired`, message: msg });
      notifications.push(msg);
      continue;
    }

    // Do not execute pending/partial fills while market is closed
    if (!next.ignoreMarketHours && !isIndianMarketOpen(inst.segment, now)) continue;

    const q = quotes[ord.instrumentId];
    if (!q) continue;

    if (ord.status === "PARTIALLY_FILLED" && ord.filledQuantity < ord.quantity) {
      const remQty = ord.quantity - ord.filledQuantity;
      const execPrice = ord.side === "BUY" ? q.ask : q.bid;
      const res = applyFillToAccount(next, {
        orderId: ord.id,
        instrument: inst,
        side: ord.side,
        orderType: ord.orderType,
        product: ord.product,
        tif: ord.tif,
        totalQuantity: ord.quantity,
        fillQuantity: remQty,
        lots: Math.max(1, Math.round(remQty / inst.lotSize)),
        limitPrice: ord.limitPrice,
        triggerPrice: ord.triggerPrice,
        stopLossPrice: ord.stopLossPrice,
        targetPrice: ord.targetPrice,
        fillPrice: execPrice,
        slippageAmount: 0,
        strategy: ord.strategy,
        emotion: ord.emotion,
        confidenceLevel: ord.confidenceLevel,
        regime: ord.regime,
        rationale: `${ord.rationale} (Remainder fill)`,
        nowIso,
        existingOrderId: ord.id,
      });
      next = res.state;
      notifications.push(res.message);
      continue;
    }

    let triggered = false;
    let execPrice = q.last;

    if ((ord.orderType === "LIMIT" || ord.orderType === "AUTO-LIMIT") && ord.limitPrice !== undefined) {
      if (ord.side === "BUY" && q.ask <= ord.limitPrice) {
        triggered = true;
        execPrice = Math.min(ord.limitPrice, q.ask);
      } else if (ord.side === "SELL" && q.bid >= ord.limitPrice) {
        triggered = true;
        execPrice = Math.max(ord.limitPrice, q.bid);
      }
    } else if (ord.orderType === "SL-M" && ord.triggerPrice !== undefined) {
      if (ord.side === "BUY" && q.last >= ord.triggerPrice) {
        triggered = true;
        execPrice = q.ask;
      } else if (ord.side === "SELL" && q.last <= ord.triggerPrice) {
        triggered = true;
        execPrice = q.bid;
      }
    } else if (ord.orderType === "SL" && ord.triggerPrice !== undefined && ord.limitPrice !== undefined) {
      if (ord.side === "BUY" && q.last >= ord.triggerPrice && q.ask <= ord.limitPrice) {
        triggered = true;
        execPrice = q.ask;
      } else if (ord.side === "SELL" && q.last <= ord.triggerPrice && q.bid >= ord.limitPrice) {
        triggered = true;
        execPrice = q.bid;
      }
    }

    if (triggered) {
      const res = applyFillToAccount(next, {
        orderId: ord.id,
        instrument: inst,
        side: ord.side,
        orderType: ord.orderType,
        product: ord.product,
        tif: ord.tif,
        totalQuantity: ord.quantity,
        fillQuantity: ord.quantity,
        lots: ord.lots,
        limitPrice: ord.limitPrice,
        triggerPrice: ord.triggerPrice,
        stopLossPrice: ord.stopLossPrice,
        targetPrice: ord.targetPrice,
        fillPrice: execPrice,
        slippageAmount: 0,
        strategy: ord.strategy,
        emotion: ord.emotion,
        confidenceLevel: ord.confidenceLevel,
        regime: ord.regime,
        rationale: ord.rationale,
        nowIso,
        existingOrderId: ord.id,
      });
      next = res.state;
      notifications.push(res.message);
    }
  }

  // 4. Check Price Alerts
  let alertsChanged = false;
  const updatedAlerts = next.alerts.map((alert) => {
    if (!alert.active) return alert;
    const q = quotes[alert.instrumentId];
    if (!q) return alert;
    const hit =
      (alert.condition === "ABOVE" && q.last >= alert.targetPrice) ||
      (alert.condition === "BELOW" && q.last <= alert.targetPrice);
    if (hit) {
      alertsChanged = true;
      notifications.push(`Price alert: ${alert.symbol} ${alert.condition.toLowerCase()} ₹${alert.targetPrice}`);
      return { ...alert, active: false, triggeredAt: nowIso };
    }
    return alert;
  });
  if (alertsChanged) {
    next = { ...next, alerts: updatedAlerts };
  }

  // 5. Automatic Virtual Capital Refill Check when depleted
  if (next.autoRefillEnabled) {
    const usedMargin = next.positions.reduce((s, p) => s + p.marginBlocked, 0);
    const unreal = next.positions.reduce((s, p) => {
      const ltp = quotes[p.instrumentId]?.last ?? p.entryPrice;
      return s + computePositionPnl(p, ltp);
    }, 0);
    const totalEquity = next.availableCash + usedMargin + unreal;
    if (totalEquity <= next.autoRefillThreshold) {
      next = performSafeAccountRefill(next, quotes, {
        mode: "AUTO",
        reason: `Account equity (₹${totalEquity.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) dropped below auto-refill threshold (₹${next.autoRefillThreshold.toLocaleString("en-IN")}).`,
        addAmount: DEFAULT_VIRTUAL_CAPITAL,
      });
      notifications.push(`Auto-Refill triggered: Added ₹10,00,000 while preserving all trade history.`);
    }
  }

  return { state: next, notifications };
}

export function buildRohitExampleJournal(brokeragePlan: BrokeragePlan): JournalTrade {
  const costs = calculateRoundTripCharges({
    segment: "NSE_EQUITY",
    product: "INTRADAY",
    buyPrice: 2200,
    sellPrice: 2255,
    quantity: 140,
    brokeragePlan,
  });
  const grossPnl = (2255 - 2200) * 140;
  const netPnl = round2(grossPnl - costs.totalCharges);
  const now = new Date().toISOString();
  return {
    id: `TRD-ROHIT-${Date.now().toString(36).toUpperCase()}`,
    instrumentId: "NSE:HINDUNILVR",
    symbol: "HINDUNILVR",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    side: "BUY",
    product: "INTRADAY",
    quantity: 140,
    entryPrice: 2200,
    exitPrice: 2255,
    plannedStopLoss: 2165,
    plannedTarget: 2255,
    grossPnl,
    charges: costs.totalCharges,
    netPnl,
    exitReason: "TARGET_HIT",
    followedStopLoss: true,
    strategy: "Intraday Breakout",
    emotion: "Disciplined",
    postEmotion: "Calm",
    confidenceLevel: 4,
    regime: "BULL",
    rationale: "Breakout above ₹2,180 resistance on volume; 1% risk sizing with 1:1.57 R:R.",
    exitReasoning: "Target ₹2,255 hit cleanly.",
    reflection: "Clean execution respecting position sizing rule and pre-planned target exit.",
    openedAt: now,
    closedAt: now,
  };
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}
