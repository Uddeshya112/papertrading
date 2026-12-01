/**
 * @module lib/paper-instruments
 * @description Multi-segment Indian market instrument catalog (NSE/BSE Equities, F&O, MCX, Currency, ETFs),
 * IST market-hours enforcement, and anchor-bounded market tick simulator.
 *
 * Tick stepping respects segment-specific tick sizes (`roundToTick`), Indian exchange trading hours (IST),
 * and tight mean-reversion around live delayed quote anchors so prices never drift far from reality.
 */

export type MarketSegment =
  | "NSE_EQUITY"
  | "BSE_EQUITY"
  | "NSE_FUTURES"
  | "NSE_OPTIONS"
  | "MCX_COMMODITY"
  | "NSE_CURRENCY"
  | "ETF_GSEC";

export type MarketRegime = "BULL" | "SIDEWAYS" | "CORRECTION" | "VOLATILITY_SPIKE";

export type OptionGreeks = {
  delta: number;
  gamma: number;
  theta: number; // per day in INR
  vega: number;
  iv: number; // percentage e.g. 16.4
  daysToExpiry: number;
  strikePrice: number;
  optionType: "CE" | "PE";
  underlyingSymbol: string;
};

export type PaperInstrument = {
  id: string;
  symbol: string;
  name: string;
  exchange: "NSE" | "BSE" | "MCX";
  segment: MarketSegment;
  sector: string;
  currency: "INR";
  lotSize: number;
  tickSize: number;
  marginPercent: number; // 100 for delivery, ~20 for intraday/futures, 100 for option buy
  basePrice: number;
  volatility: number; // per-tick fractional sigma
  spreadBps: number; // bid-ask spread in basis points
  tradingViewSymbol: string;
  expiryDate?: string;
  spotReference?: number;
  unitLabel?: string;
  greeks?: OptionGreeks;
};

export type LiveQuote = {
  instrumentId: string;
  last: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  bid: number;
  ask: number;
  change: number;
  changePercent: number;
  volume: number;
  openInterest?: number;
  anchorPrice?: number;
  history: number[];
  updatedAt: string;
};

export const SEGMENT_LABELS: Record<MarketSegment, string> = {
  NSE_EQUITY: "NSE Equities",
  BSE_EQUITY: "BSE Equities",
  NSE_FUTURES: "NSE Futures",
  NSE_OPTIONS: "NSE Options",
  MCX_COMMODITY: "MCX Commodities",
  NSE_CURRENCY: "Currency Derivatives",
  ETF_GSEC: "ETFs & G-Secs",
};

export const REGIME_META: Record<
  MarketRegime,
  { label: string; drift: number; volMultiplier: number; description: string }
> = {
  SIDEWAYS: {
    label: "Realistic / Sideways",
    drift: 0.0,
    volMultiplier: 0.55,
    description: "Anchored to live quotes with minimal noise — ideal for realistic paper trading.",
  },
  BULL: {
    label: "Trending Bull",
    drift: 0.00045,
    volMultiplier: 1.0,
    description: "Steady upward momentum across indices and large caps.",
  },
  CORRECTION: {
    label: "Sharp Correction",
    drift: -0.00055,
    volMultiplier: 1.35,
    description: "Broad sell-off testing stop-loss discipline and short-selling setups.",
  },
  VOLATILITY_SPIKE: {
    label: "RBI / Budget Volatility Spike",
    drift: 0.0,
    volMultiplier: 2.25,
    description: "Sharp two-way volatility swings simulating macro announcements, slippage, and IV expansion.",
  },
};

export const LEGACY_INSTRUMENT_ALIASES: Record<string, string> = {
  "NSE:TATAMOTORS": "NSE:TMPV",
};

export function normalizeInstrumentId(id: string): string {
  return LEGACY_INSTRUMENT_ALIASES[id] ?? id;
}

export const PAPER_INSTRUMENTS: PaperInstrument[] = [
  // NSE Cash Equities
  {
    id: "NSE:HINDUNILVR",
    symbol: "HINDUNILVR",
    name: "Hindustan Unilever Ltd (FMCG)",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "FMCG",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 2200.0,
    volatility: 0.0022,
    spreadBps: 4,
    tradingViewSymbol: "BSE:HINDUNILVR",
  },
  {
    id: "NSE:RELIANCE",
    symbol: "RELIANCE",
    name: "Reliance Industries Ltd",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "Energy & Telecom",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 1450.0,
    volatility: 0.0028,
    spreadBps: 4,
    tradingViewSymbol: "BSE:RELIANCE",
  },
  {
    id: "NSE:TCS",
    symbol: "TCS",
    name: "Tata Consultancy Services Ltd",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "IT Services",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 4120.0,
    volatility: 0.0024,
    spreadBps: 4,
    tradingViewSymbol: "BSE:TCS",
  },
  {
    id: "NSE:HDFCBANK",
    symbol: "HDFCBANK",
    name: "HDFC Bank Ltd",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "Banking",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 1745.0,
    volatility: 0.0025,
    spreadBps: 3,
    tradingViewSymbol: "BSE:HDFCBANK",
  },
  {
    id: "NSE:INFY",
    symbol: "INFY",
    name: "Infosys Ltd",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "IT Services",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 1890.0,
    volatility: 0.0026,
    spreadBps: 4,
    tradingViewSymbol: "BSE:INFY",
  },
  {
    id: "NSE:ICICIBANK",
    symbol: "ICICIBANK",
    name: "ICICI Bank Ltd",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "Banking",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 1295.0,
    volatility: 0.0027,
    spreadBps: 4,
    tradingViewSymbol: "BSE:ICICIBANK",
  },
  {
    id: "NSE:SBIN",
    symbol: "SBIN",
    name: "State Bank of India",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "PSU Banking",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 835.0,
    volatility: 0.0032,
    spreadBps: 5,
    tradingViewSymbol: "BSE:SBIN",
  },
  {
    id: "NSE:TMPV",
    symbol: "TMPV",
    name: "Tata Motors Passenger Vehicles Ltd (formerly TATAMOTORS)",
    exchange: "NSE",
    segment: "NSE_EQUITY",
    sector: "Automobiles",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 260.85,
    volatility: 0.0035,
    spreadBps: 6,
    tradingViewSymbol: "BSE:TMPV",
  },
  // BSE Cash Equities
  {
    id: "BSE:TITAN",
    symbol: "TITAN",
    name: "Titan Company Ltd (BSE)",
    exchange: "BSE",
    segment: "BSE_EQUITY",
    sector: "Consumer Durables",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 3460.0,
    volatility: 0.0029,
    spreadBps: 6,
    tradingViewSymbol: "BSE:TITAN",
  },
  {
    id: "BSE:MARUTI",
    symbol: "MARUTI",
    name: "Maruti Suzuki India Ltd (BSE)",
    exchange: "BSE",
    segment: "BSE_EQUITY",
    sector: "Automobiles",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.05,
    marginPercent: 20,
    basePrice: 12180.0,
    volatility: 0.0024,
    spreadBps: 5,
    tradingViewSymbol: "BSE:MARUTI",
  },
  // NSE Equity Futures
  {
    id: "NFO:NIFTY-FUT",
    symbol: "NIFTY FUT",
    name: "Nifty 50 Monthly Futures",
    exchange: "NSE",
    segment: "NSE_FUTURES",
    sector: "Index Derivatives",
    currency: "INR",
    lotSize: 65,
    tickSize: 0.05,
    marginPercent: 14, // SPAN + Exposure margin
    basePrice: 24560.0,
    spotReference: 24495.0,
    expiryDate: "Last Thu of Month",
    volatility: 0.0021,
    spreadBps: 3,
    tradingViewSymbol: "NSE:NIFTY",
  },
  {
    id: "NFO:BANKNIFTY-FUT",
    symbol: "BANKNIFTY FUT",
    name: "Bank Nifty Monthly Futures",
    exchange: "NSE",
    segment: "NSE_FUTURES",
    sector: "Index Derivatives",
    currency: "INR",
    lotSize: 30,
    tickSize: 0.05,
    marginPercent: 15,
    basePrice: 52180.0,
    spotReference: 52040.0,
    expiryDate: "Last Thu of Month",
    volatility: 0.0029,
    spreadBps: 4,
    tradingViewSymbol: "NSE:BANKNIFTY",
  },
  // NSE Equity Options
  {
    id: "NFO:NIFTY-24500-CE",
    symbol: "NIFTY 24500 CE",
    name: "Nifty 50 24500 Call Option",
    exchange: "NSE",
    segment: "NSE_OPTIONS",
    sector: "Index Options",
    currency: "INR",
    lotSize: 65,
    tickSize: 0.05,
    marginPercent: 100, // Full premium for buying; seller margin handled in engine
    basePrice: 184.5,
    expiryDate: "Weekly Thu",
    volatility: 0.0115,
    spreadBps: 18,
    tradingViewSymbol: "NSE:NIFTY",
    greeks: {
      delta: 0.54,
      gamma: 0.0014,
      theta: -16.8,
      vega: 11.2,
      iv: 14.2,
      daysToExpiry: 5,
      strikePrice: 24500,
      optionType: "CE",
      underlyingSymbol: "NIFTY 50",
    },
  },
  {
    id: "NFO:NIFTY-24500-PE",
    symbol: "NIFTY 24500 PE",
    name: "Nifty 50 24500 Put Option",
    exchange: "NSE",
    segment: "NSE_OPTIONS",
    sector: "Index Options",
    currency: "INR",
    lotSize: 65,
    tickSize: 0.05,
    marginPercent: 100,
    basePrice: 158.0,
    expiryDate: "Weekly Thu",
    volatility: 0.012,
    spreadBps: 18,
    tradingViewSymbol: "NSE:NIFTY",
    greeks: {
      delta: -0.46,
      gamma: 0.0014,
      theta: -15.4,
      vega: 11.0,
      iv: 14.8,
      daysToExpiry: 5,
      strikePrice: 24500,
      optionType: "PE",
      underlyingSymbol: "NIFTY 50",
    },
  },
  {
    id: "NFO:BANKNIFTY-52000-CE",
    symbol: "BANKNIFTY 52000 CE",
    name: "Bank Nifty 52000 Call Option",
    exchange: "NSE",
    segment: "NSE_OPTIONS",
    sector: "Index Options",
    currency: "INR",
    lotSize: 30,
    tickSize: 0.05,
    marginPercent: 100,
    basePrice: 412.0,
    expiryDate: "Monthly Thu",
    volatility: 0.0135,
    spreadBps: 20,
    tradingViewSymbol: "NSE:BANKNIFTY",
    greeks: {
      delta: 0.52,
      gamma: 0.0007,
      theta: -29.5,
      vega: 24.6,
      iv: 16.5,
      daysToExpiry: 7,
      strikePrice: 52000,
      optionType: "CE",
      underlyingSymbol: "BANKNIFTY",
    },
  },
  // MCX Commodities
  {
    id: "MCX:GOLDM-FUT",
    symbol: "GOLDM FUT",
    name: "MCX Gold Mini Futures (100g)",
    exchange: "MCX",
    segment: "MCX_COMMODITY",
    sector: "Bullion",
    currency: "INR",
    lotSize: 10, // Quoted per 10g, 100g lot = 10x quote
    tickSize: 1.0,
    marginPercent: 10,
    basePrice: 78450.0,
    unitLabel: "per 10g (100g lot)",
    expiryDate: "5th of Contract Month",
    volatility: 0.0019,
    spreadBps: 6,
    tradingViewSymbol: "TVC:GOLD",
  },
  {
    id: "MCX:CRUDEOIL-FUT",
    symbol: "CRUDEOIL FUT",
    name: "MCX Crude Oil Futures (100 bbl)",
    exchange: "MCX",
    segment: "MCX_COMMODITY",
    sector: "Energy",
    currency: "INR",
    lotSize: 100,
    tickSize: 1.0,
    marginPercent: 18,
    basePrice: 5980.0,
    unitLabel: "INR/barrel (100 bbl lot)",
    expiryDate: "19th of Contract Month",
    volatility: 0.0042,
    spreadBps: 8,
    tradingViewSymbol: "TVC:USOIL",
  },
  // NSE Currency Derivatives
  {
    id: "CDS:USDINR-FUT",
    symbol: "USDINR FUT",
    name: "USD/INR Currency Futures (1,000 USD)",
    exchange: "NSE",
    segment: "NSE_CURRENCY",
    sector: "Currency",
    currency: "INR",
    lotSize: 1000,
    tickSize: 0.0025,
    marginPercent: 5,
    basePrice: 84.425,
    unitLabel: "INR/USD (1,000 USD lot)",
    expiryDate: "2 working days before month-end",
    volatility: 0.0005,
    spreadBps: 2,
    tradingViewSymbol: "FX_IDC:USDINR",
  },
  // ETFs & G-Secs
  {
    id: "NSE:NIFTYBEES",
    symbol: "NIFTYBEES",
    name: "Nippon India ETF Nifty 50 BeES",
    exchange: "NSE",
    segment: "ETF_GSEC",
    sector: "Index ETF",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.01,
    marginPercent: 100,
    basePrice: 274.5,
    volatility: 0.0016,
    spreadBps: 4,
    tradingViewSymbol: "BSE:NIFTYBEES",
  },
  {
    id: "NSE:LIQUIDBEES",
    symbol: "LIQUIDBEES",
    name: "Nippon India ETF Liquid BeES (G-Sec / Cash)",
    exchange: "NSE",
    segment: "ETF_GSEC",
    sector: "Liquid / G-Sec",
    currency: "INR",
    lotSize: 1,
    tickSize: 0.01,
    marginPercent: 100,
    basePrice: 1000.0,
    volatility: 0.00005,
    spreadBps: 1,
    tradingViewSymbol: "BSE:LIQUIDBEES",
  },
];

// ============================================================================
// Indian Market Hours (IST / Asia/Kolkata)
// ============================================================================

export type IstTimeParts = {
  weekday: string; // "Mon", "Tue", ...
  isWeekend: boolean;
  dateKey: string; // "YYYY-MM-DD" in IST
  hours: number;
  minutes: number;
  totalMinutes: number;
};

export function getIstTimeParts(now: Date = new Date()): IstTimeParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const weekday = map.weekday ?? "Mon";
  const isWeekend = weekday === "Sat" || weekday === "Sun";
  const year = map.year ?? "2026";
  const month = map.month ?? "01";
  const day = map.day ?? "01";
  const hours = Number(map.hour ?? "0") % 24;
  const minutes = Number(map.minute ?? "0");
  return {
    weekday,
    isWeekend,
    dateKey: `${year}-${month}-${day}`,
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
  };
}

/** Official 2026 NSE/BSE trading holidays (YYYY-MM-DD in IST). */
export const NSE_HOLIDAYS_2026 = new Set<string>([
  "2026-01-26", // Republic Day
  "2026-02-15", // Mahashivratri
  "2026-03-03", // Holi
  "2026-03-26", // Shri Ram Navami
  "2026-03-31", // Shri Mahavir Jayanti
  "2026-04-03", // Good Friday
  "2026-04-14", // Dr. Baba Saheb Ambedkar Jayanti
  "2026-05-01", // Maharashtra Day
  "2026-05-27", // Bakri Id
  "2026-06-26", // Muharram
  "2026-08-15", // Independence Day
  "2026-09-14", // Ganesh Chaturthi
  "2026-10-02", // Mahatma Gandhi Jayanti
  "2026-10-20", // Dussehra
  "2026-11-10", // Diwali-Balipratipada
  "2026-11-24", // Prakash Gurpurb Sri Guru Nanak Dev
  "2026-12-25", // Christmas
]);

/**
 * Checks whether Indian market trading hours are currently active in IST:
 * - When `ignoreMarketHours` is true (Practice 24x7 Mode), always returns true.
 * - NSE/BSE Equities, F&O, ETFs, Currency: Mon–Fri (excluding NSE holidays) 09:15 – 15:30 IST.
 * - MCX Commodities: Mon–Fri 09:00 – 23:30 IST.
 */
export function isIndianMarketOpen(
  segment?: MarketSegment,
  now: Date = new Date(),
  ignoreMarketHours = false
): boolean {
  if (ignoreMarketHours) return true;
  const ist = getIstTimeParts(now);
  if (ist.isWeekend) return false;
  if (segment === "MCX_COMMODITY") {
    return ist.totalMinutes >= 9 * 60 && ist.totalMinutes < 23 * 60 + 30;
  }
  if (NSE_HOLIDAYS_2026.has(ist.dateKey)) return false;
  return ist.totalMinutes >= 9 * 60 + 15 && ist.totalMinutes < 15 * 60 + 30;
}

export function getMarketHoursLabel(segment?: MarketSegment): string {
  if (segment === "MCX_COMMODITY") return "MCX hours: 9:00 AM – 11:30 PM IST (Mon–Fri)";
  return "NSE/BSE hours: 9:15 AM – 3:30 PM IST (Mon–Fri)";
}

/**
 * True when intraday (MIS) auto-square-off window has been reached (3:20 PM IST for NSE/BSE, 11:20 PM IST for MCX)
 * or when a position was opened on a prior IST calendar day.
 */
export function isIntradaySquareOffDue(
  openedAtIso: string,
  segment: MarketSegment,
  now: Date = new Date()
): boolean {
  const nowIst = getIstTimeParts(now);
  const openedDate = new Date(openedAtIso);
  if (Number.isFinite(openedDate.getTime())) {
    const openedIst = getIstTimeParts(openedDate);
    if (openedIst.dateKey < nowIst.dateKey) return true;
  }
  if (nowIst.isWeekend) return true;
  const squareOffMin = segment === "MCX_COMMODITY" ? 23 * 60 + 20 : 15 * 60 + 20;
  return nowIst.totalMinutes >= squareOffMin;
}

/**
 * True when a DAY order has expired (prior IST calendar day or past today's market close).
 */
export function isDayOrderExpired(
  createdAtIso: string,
  segment: MarketSegment,
  now: Date = new Date()
): boolean {
  const nowIst = getIstTimeParts(now);
  const createdDate = new Date(createdAtIso);
  if (Number.isFinite(createdDate.getTime())) {
    const createdIst = getIstTimeParts(createdDate);
    if (createdIst.dateKey < nowIst.dateKey) return true;
  }
  const closeMin = segment === "MCX_COMMODITY" ? 23 * 60 + 30 : 15 * 60 + 30;
  return nowIst.isWeekend || nowIst.totalMinutes >= closeMin;
}

export function getMarketCloseIso(segment: MarketSegment, now: Date = new Date()): string {
  const ist = getIstTimeParts(now);
  const closeTime = segment === "MCX_COMMODITY" ? "23:30:00" : "15:30:00";
  return `${ist.dateKey}T${closeTime}+05:30`;
}

export function roundToTick(price: number, tickSize: number): number {
  const rounded = Math.round(price / tickSize) * tickSize;
  const decimals = tickSize < 0.01 ? 4 : 2;
  return Number(Math.max(tickSize, rounded).toFixed(decimals));
}

export function createInitialQuotes(): Record<string, LiveQuote> {
  const quotes: Record<string, LiveQuote> = {};
  const fixedInitTs = "2026-01-01T09:15:00.000Z";

  for (const inst of PAPER_INSTRUMENTS) {
    const history: number[] = [];
    let p = inst.basePrice * (1 - inst.volatility * 2);
    for (let i = 0; i < 36; i++) {
      const wave = Math.sin(i * 0.45 + (inst.basePrice % 7)) * inst.volatility * 0.85;
      p = roundToTick(p * (1 + wave + (i > 24 ? inst.volatility * 0.12 : 0)), inst.tickSize);
      history.push(p);
    }
    const last = inst.basePrice;
    history[history.length - 1] = last;
    const open = history[0];
    const high = Math.max(...history);
    const low = Math.min(...history);
    const halfSpread = last * (inst.spreadBps / 20000);
    const bid = roundToTick(last - halfSpread, inst.tickSize);
    const ask = roundToTick(last + halfSpread, inst.tickSize);
    const prevClose = roundToTick(open * 0.997, inst.tickSize);
    const change = Number((last - prevClose).toFixed(4));
    const changePercent = Number(((change / prevClose) * 100).toFixed(2));

    quotes[inst.id] = {
      instrumentId: inst.id,
      last,
      open,
      high,
      low,
      prevClose,
      bid,
      ask,
      change,
      changePercent,
      volume: Math.floor(120000 + ((inst.basePrice * 137) % 850000)),
      openInterest:
        inst.segment === "NSE_FUTURES" || inst.segment === "NSE_OPTIONS" || inst.segment === "MCX_COMMODITY"
          ? Math.floor(450000 + ((inst.basePrice * 91) % 1900000))
          : undefined,
      history,
      updatedAt: fixedInitTs,
    };
  }
  return quotes;
}

export function stepMarketQuotes(
  prevQuotes: Record<string, LiveQuote>,
  regime: MarketRegime,
  now: Date = new Date(),
  ignoreMarketHours = false
): Record<string, LiveQuote> {
  const meta = REGIME_META[regime];
  const nextQuotes: Record<string, LiveQuote> = {};
  const nowIso = now.toISOString();

  for (const inst of PAPER_INSTRUMENTS) {
    const prev = prevQuotes[inst.id];
    if (!prev) continue;

    // Do not move prices outside Indian market hours for this segment
    if (!isIndianMarketOpen(inst.segment, now, ignoreMarketHours)) {
      nextQuotes[inst.id] = prev;
      continue;
    }

    // Box-Muller approximate Gaussian shock
    const u1 = Math.max(1e-7, Math.random());
    const u2 = Math.random();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

    const hasLiveAnchor = typeof prev.anchorPrice === "number" && prev.anchorPrice > 0;
    let rawNext: number;

    if (hasLiveAnchor && regime === "SIDEWAYS") {
      // Realistic / Sideways mode stays tightly anchored (±0.35%) to real delayed quotes
      const anchor = prev.anchorPrice!;
      const microSigma = inst.volatility * 0.15;
      const pullToAnchor = ((anchor - prev.last) / anchor) * 0.25;
      const pctMove = pullToAnchor + z * microSigma;
      const minBound = anchor * 0.9965;
      const maxBound = anchor * 1.0035;
      rawNext = Math.min(maxBound, Math.max(minBound, prev.last * (1 + pctMove)));
    } else {
      const sigma = inst.volatility * meta.volMultiplier * 0.55;
      const reference = hasLiveAnchor ? prev.anchorPrice! : prev.prevClose > 0 ? prev.prevClose : inst.basePrice;
      const meanReversion = ((reference - prev.last) / reference) * 0.015;
      let pctMove = meta.drift + meanReversion + z * sigma;

      if (inst.segment === "NSE_OPTIONS" && inst.greeks) {
        const thetaImpact = (inst.greeks.theta / Math.max(prev.last, 10)) * 0.002;
        pctMove += thetaImpact;
      }

      const maxBand = regime === "VOLATILITY_SPIKE" ? 0.06 : 0.035;
      rawNext = Math.min(
        reference * (1 + maxBand),
        Math.max(reference * (1 - maxBand), prev.last * (1 + pctMove))
      );
    }

    const last = roundToTick(Math.max(inst.tickSize * 5, rawNext), inst.tickSize);
    const spreadMultiplier = regime === "VOLATILITY_SPIKE" ? 1.8 : 1.0;
    const halfSpread = last * ((inst.spreadBps * spreadMultiplier) / 20000);
    const bid = roundToTick(last - halfSpread, inst.tickSize);
    const ask = roundToTick(last + halfSpread, inst.tickSize);
    const high = Math.max(prev.high, last);
    const low = Math.min(prev.low, last);
    const change = Number((last - prev.prevClose).toFixed(4));
    const changePercent = Number(((change / prev.prevClose) * 100).toFixed(2));
    const history = [...prev.history.slice(-47), last];

    nextQuotes[inst.id] = {
      ...prev,
      last,
      bid,
      ask,
      high,
      low,
      change,
      changePercent,
      volume: prev.volume + Math.floor(Math.random() * 4200 + 250),
      openInterest: prev.openInterest
        ? Math.max(1000, prev.openInterest + Math.floor((Math.random() - 0.48) * 1800))
        : undefined,
      history,
      updatedAt: nowIso,
    };
  }
  return nextQuotes;
}

export function getInstrumentById(id: string): PaperInstrument {
  const normalized = normalizeInstrumentId(id);
  return PAPER_INSTRUMENTS.find((item) => item.id === normalized) ?? PAPER_INSTRUMENTS[0];
}

const QUOTES_SESSION_KEY = "tradeguru_quotes_snapshot_v1";
const QUOTES_TTL_MS = 5 * 60 * 1000;

export function getCanonicalAtmStrike(
  underlying: "NIFTY" | "BANKNIFTY",
  quotes: Record<string, LiveQuote>
): number {
  const futId = underlying === "NIFTY" ? "NFO:NIFTY-FUT" : "NFO:BANKNIFTY-FUT";
  const futQuote = quotes[futId];
  const baseSpot = underlying === "NIFTY" ? 24500 : 52100;
  const basis = underlying === "NIFTY" ? 55 : 120;
  const step = underlying === "NIFTY" ? 50 : 100;
  const spot = futQuote ? futQuote.last - basis : baseSpot;
  return Math.round(spot / step) * step;
}

export function getDynamicInstrumentDisplay(
  inst: PaperInstrument,
  quotes: Record<string, LiveQuote>
): { symbol: string; name: string; strike?: number } {
  if (inst.id === "NFO:NIFTY-24500-CE" || inst.id === "NFO:NIFTY-24500-PE") {
    const atm = getCanonicalAtmStrike("NIFTY", quotes);
    const opt = inst.id.endsWith("-CE") ? "CE" : "PE";
    return {
      symbol: `NIFTY ${atm} ${opt}`,
      name: `Nifty 50 ${atm} ${opt === "CE" ? "Call" : "Put"} Option (ATM)`,
      strike: atm,
    };
  }
  if (inst.id === "NFO:BANKNIFTY-52000-CE" || inst.id === "NFO:BANKNIFTY-52000-PE") {
    const atm = getCanonicalAtmStrike("BANKNIFTY", quotes);
    const opt = inst.id.endsWith("-CE") ? "CE" : "PE";
    return {
      symbol: `BANKNIFTY ${atm} ${opt}`,
      name: `Bank Nifty ${atm} ${opt === "CE" ? "Call" : "Put"} Option (ATM)`,
      strike: atm,
    };
  }
  return { symbol: inst.symbol, name: inst.name, strike: inst.greeks?.strikePrice };
}

export function loadSessionQuotes(): Record<string, LiveQuote> {
  const fresh = createInitialQuotes();
  if (typeof window === "undefined") return fresh;
  try {
    const raw = window.sessionStorage.getItem(QUOTES_SESSION_KEY);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as { savedAt?: number; quotes?: Record<string, LiveQuote> };
    if (!parsed?.savedAt || Date.now() - parsed.savedAt > QUOTES_TTL_MS || !parsed.quotes) {
      return fresh;
    }
    const merged: Record<string, LiveQuote> = { ...fresh };
    for (const [id, q] of Object.entries(parsed.quotes)) {
      const normalizedId = normalizeInstrumentId(id);
      if (merged[normalizedId] && Number.isFinite(q.last) && q.last > 0) {
        merged[normalizedId] = { ...merged[normalizedId], ...q, instrumentId: normalizedId };
      }
    }
    return merged;
  } catch {
    return fresh;
  }
}

export function saveSessionQuotes(quotes: Record<string, LiveQuote>): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      QUOTES_SESSION_KEY,
      JSON.stringify({ savedAt: Date.now(), quotes })
    );
  } catch {
    /* ignore storage quota errors */
  }
}
