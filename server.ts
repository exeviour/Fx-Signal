import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB limit
const FETCH_TIMEOUT_MS = 10_000;

interface RawSignalRecord {
  id?: unknown;
  side?: unknown;
  direction?: unknown;
  type?: unknown;
  symbol?: unknown;
  pair?: unknown;
  asset?: unknown;
  entry?: unknown;
  entryPrice?: unknown;
  sl?: unknown;
  stopLoss?: unknown;
  tp?: unknown;
  tp1?: unknown;
  tp2?: unknown;
  takeProfit?: unknown;
  hitPrice?: unknown;
  hitLevel?: unknown;
  status?: unknown;
  state?: unknown;
  market?: unknown;
  timeframe?: unknown;
  tf?: unknown;
  timestamp?: unknown;
  time?: unknown;
  createdAt?: unknown;
  notes?: unknown;
  comment?: unknown;
}

interface DerivCandle {
  epoch: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

function isPrivateOrBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (net.isIPv4(lower)) {
    return isPrivateOrBlockedIpv4(lower);
  }
  if (net.isIPv6(lower)) {
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('::ffff:')) {
      const mappedV4 = lower.slice(7);
      if (net.isIPv4(mappedV4)) {
        return isPrivateOrBlockedIpv4(mappedV4);
      }
    }
    if (
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function validateExternalHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid feed URL format. Include https:// or http://.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// feed URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Feed URLs must not contain embedded credentials.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Private or loopback IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve feed hostname.');
  }
  for (const record of records) {
    if (isPrivateOrBlockedIp(record.address)) {
      throw new Error('Feed hostname resolved to a restricted network address.');
    }
  }

  return parsed;
}

function normalizeSignals(decoded: unknown): Array<Record<string, unknown>> {
  let rawList: unknown[] = [];

  if (Array.isArray(decoded)) {
    rawList = decoded;
  } else if (decoded && typeof decoded === 'object') {
    const obj = decoded as Record<string, unknown>;
    if (Array.isArray(obj.signals)) {
      rawList = obj.signals;
    } else if (Array.isArray(obj.data)) {
      rawList = obj.data;
    } else if (Array.isArray(obj.items)) {
      rawList = obj.items;
    } else {
      throw new Error('JSON response must be an array or contain a "signals" array.');
    }
  } else {
    throw new Error('Feed endpoint did not return a valid JSON object or array.');
  }

  return rawList
    .filter((entry): entry is RawSignalRecord => Boolean(entry) && typeof entry === 'object')
    .map((item, idx) => {
      const sideRaw = item.side ?? item.direction ?? item.type ?? 'BUY';
      const symbolRaw = item.symbol ?? item.pair ?? item.asset ?? 'UNKNOWN';
      const entryRaw = item.entry ?? item.entryPrice ?? '—';
      const slRaw = item.sl ?? item.stopLoss ?? '—';
      const tpRaw = item.tp ?? item.tp2 ?? item.takeProfit ?? '—';
      const tp1Raw = item.tp1;
      const tp2Raw = item.tp2 ?? tpRaw;
      const statusRaw = item.status ?? item.state ?? 'OPEN';
      const idRaw = item.id ?? `${String(symbolRaw)}-${idx}-${String(entryRaw)}`;

      return {
        id: String(idRaw),
        side: String(sideRaw).toUpperCase().trim(),
        symbol: String(symbolRaw).trim(),
        entry: typeof entryRaw === 'number' || typeof entryRaw === 'string' ? entryRaw : String(entryRaw),
        sl: typeof slRaw === 'number' || typeof slRaw === 'string' ? slRaw : String(slRaw),
        tp: typeof tpRaw === 'number' || typeof tpRaw === 'string' ? tpRaw : String(tpRaw),
        tp1:
          tp1Raw !== undefined && (typeof tp1Raw === 'number' || typeof tp1Raw === 'string')
            ? tp1Raw
            : undefined,
        tp2: typeof tp2Raw === 'number' || typeof tp2Raw === 'string' ? tp2Raw : undefined,
        hitPrice:
          item.hitPrice !== undefined &&
          (typeof item.hitPrice === 'number' || typeof item.hitPrice === 'string')
            ? item.hitPrice
            : undefined,
        hitLevel: item.hitLevel ? String(item.hitLevel) : undefined,
        status: String(statusRaw).toUpperCase().trim(),
        market: item.market ? String(item.market) : undefined,
        timeframe: item.timeframe ? String(item.timeframe) : item.tf ? String(item.tf) : undefined,
        timestamp: item.timestamp
          ? String(item.timestamp)
          : item.time
            ? String(item.time)
            : item.createdAt
              ? String(item.createdAt)
              : undefined,
        notes: item.notes ? String(item.notes) : item.comment ? String(item.comment) : undefined,
      };
    });
}

async function fetchExternalJsonWithValidation(initialUrl: string): Promise<unknown> {
  let currentUrl = await validateExternalHttpUrl(initialUrl);
  let redirects = 0;

  while (redirects <= 2) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json, text/plain;q=0.9',
          'User-Agent': 'SignalPulse-FeedClient/1.0',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || redirects >= 2) {
          throw new Error(`Feed returned redirect HTTP ${response.status} without a valid target.`);
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validateExternalHttpUrl(nextUrl);
        redirects += 1;
        continue;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader && Number.parseInt(contentLengthHeader, 10) > MAX_PAYLOAD_BYTES) {
        throw new Error('Feed payload exceeds the 2 MB maximum size.');
      }

      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_PAYLOAD_BYTES) {
        throw new Error('Feed payload exceeds the 2 MB maximum size.');
      }

      return JSON.parse(text) as unknown;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while fetching feed.');
}

function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function fetchDerivCandlesViaWs(
  symbols: Array<{ code: string; label: string; decimals: number }>,
  granularity: number,
): Promise<Array<{ symbol: string; code: string; decimals: number; candles: DerivCandle[] }>> {
  const configuredAppId = process.env.DERIV_APP_ID?.trim();
  const wsUrl = configuredAppId
    ? `wss://api.derivws.com/trading/v1/options/ws/public?app_id=${encodeURIComponent(configuredAppId)}`
    : 'wss://api.derivws.com/trading/v1/options/ws/public';

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const results: Array<{ symbol: string; code: string; decimals: number; candles: DerivCandle[] }> = [];
    const symbolMap = new Map(symbols.map((s) => [s.code, s]));

    const timeout = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // ignore close error
      }
      if (results.length > 0) {
        resolve(results);
      } else {
        reject(new Error('Deriv market WebSocket timed out.'));
      }
    }, 9000);

    ws.addEventListener('open', () => {
      for (const item of symbols) {
        ws.send(
          JSON.stringify({
            ticks_history: item.code,
            adjust_start_time: 1,
            count: 80,
            end: 'latest',
            granularity,
            style: 'candles',
            passthrough: { code: item.code },
          }),
        );
      }
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          msg_type?: string;
          candles?: Array<{
            epoch: number;
            open: string | number;
            high: string | number;
            low: string | number;
            close: string | number;
          }>;
          echo_req?: { ticks_history?: string };
          passthrough?: { code?: string };
          error?: { message?: string };
        };

        const code = msg.passthrough?.code ?? msg.echo_req?.ticks_history;
        if (!code) return;
        const meta = symbolMap.get(code);
        if (!meta) return;

        if (msg.candles && Array.isArray(msg.candles)) {
          results.push({
            symbol: meta.label,
            code: meta.code,
            decimals: meta.decimals,
            candles: msg.candles.map((c) => ({
              epoch: Number(c.epoch),
              open: Number(c.open),
              high: Number(c.high),
              low: Number(c.low),
              close: Number(c.close),
            })),
          });
        } else if (msg.error) {
          results.push({
            symbol: meta.label,
            code: meta.code,
            decimals: meta.decimals,
            candles: [],
          });
        }

        if (results.length >= symbols.length) {
          clearTimeout(timeout);
          try {
            ws.close();
          } catch {
            // ignore
          }
          resolve(results);
        }
      } catch {
        // ignore malformed frame
      }
    });

    ws.addEventListener('error', () => {
      clearTimeout(timeout);
      reject(new Error('Could not connect to Deriv WebSocket market feed.'));
    });
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/integrations/status', (_req, res) => {
    res.json({
      derivConfigured: Boolean(process.env.DERIV_API_TOKEN?.trim() && process.env.DERIV_APP_ID?.trim()),
      telegramConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
      ),
    });
  });

  app.get('/api/deriv/account', async (_req, res) => {
    const token = process.env.DERIV_API_TOKEN?.trim();
    const appId = process.env.DERIV_APP_ID?.trim();

    if (!token || !appId) {
      res.status(503).json({
        configured: false,
        error: 'Configure DERIV_API_TOKEN and DERIV_APP_ID in Settings -> Secrets to inspect your Deriv account.',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch('https://api.derivws.com/trading/v1/options/accounts', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Deriv-App-ID': appId,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        res.status(response.status).json({
          configured: true,
          connected: false,
          error:
            typeof payload.message === 'string'
              ? payload.message
              : `Deriv REST API returned HTTP ${response.status}`,
        });
        return;
      }

      res.json({
        configured: true,
        connected: true,
        accounts: payload.data ?? payload,
      });
    } catch (err) {
      res.status(502).json({
        configured: true,
        connected: false,
        error: err instanceof Error ? err.message : 'Unable to reach Deriv REST API.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  const ALLOWED_GRANULARITIES = new Map<number, string>([
    [60, 'M1'],
    [300, 'M5'],
    [900, 'M15'],
    [1800, 'M30'],
    [3600, 'H1'],
    [14400, 'H4'],
  ]);

  const TRACKED_DERIV_SYMBOLS = [
    { code: 'BOOM500', label: 'Boom 500 Index', decimals: 2 },
    { code: 'CRASH500', label: 'Crash 500 Index', decimals: 2 },
    { code: 'CRASH1000', label: 'Crash 1000 Index', decimals: 2 },
    { code: 'BOOM1000', label: 'Boom 1000 Index', decimals: 2 },
    { code: 'R_75', label: 'Volatility 75 Index', decimals: 2 },
    { code: 'R_100', label: 'Volatility 100 Index', decimals: 2 },
    { code: '1HZ100V', label: 'Volatility 100 (1s) Index', decimals: 2 },
    { code: 'frxXAUUSD', label: 'XAUUSD (Gold)', decimals: 2 },
    { code: 'frxEURUSD', label: 'EURUSD', decimals: 5 },
  ];

  interface TrackedSignalState {
    id: string;
    code: string;
    side: 'BUY' | 'SELL';
    symbol: string;
    entry: string;
    sl: string;
    tp: string;
    tp1: string;
    tp2: string;
    entryNum: number;
    slNum: number;
    tp1Num: number;
    tp2Num: number;
    hitPrice?: string;
    hitLevel?: string;
    status: 'OPEN' | 'IN PROFITS' | 'TP 1 HIT' | 'TP 2 HIT' | 'SL HIT';
    market: string;
    timeframe: string;
    timestamp: string;
    notes: string;
    alertedOpen: boolean;
    alertedInProfit: boolean;
    alertedTp1: boolean;
    alertedClose: boolean;
    openedEpoch: number;
  }

  interface HitEventRecord {
    id: string;
    side: 'BUY' | 'SELL';
    symbol: string;
    entry: string;
    sl: string;
    tp: string;
    tp1: string;
    tp2: string;
    hitPrice: string;
    hitLevel: string;
    status: 'IN PROFITS' | 'TP 1 HIT' | 'TP 2 HIT' | 'SL HIT';
    market: string;
    timeframe: string;
    timestamp: string;
    notes: string;
  }

  const SCANNER_STATE_FILE = '/tmp/signalpulse-scanner-state-v2.json';

  const autoScanner = {
    enabled: true,
    granularity: 300,
    atrMult: 2.0,
    riskReward: 2.2,
    intervalSeconds: 20,
    lastScanAt: null as string | null,
    alertsSentCount: 0,
    tpHitsCount: 0,
    slHitsCount: 0,
    skippedChoppyCount: 0,
    lastDispatchError: null as string | null,
    isScanning: false,
    trackedSetups: new Map<string, TrackedSignalState>(),
    cooldownUntilEpoch: new Map<string, number>(),
    sentOpenAtMs: new Map<string, number>(),
    sentAlertKeys: new Map<string, number>(),
    hitHistory: [] as HitEventRecord[],
  };

  function pruneExpiredDedups(nowMs = Date.now()) {
    for (const [k, exp] of autoScanner.sentOpenAtMs.entries()) {
      if (exp <= nowMs) autoScanner.sentOpenAtMs.delete(k);
    }
    for (const [k, exp] of autoScanner.sentAlertKeys.entries()) {
      if (exp <= nowMs) autoScanner.sentAlertKeys.delete(k);
    }
  }

  function loadPersistedScannerState() {
    const nowMs = Date.now();
    try {
      if (!fs.existsSync(SCANNER_STATE_FILE)) return;
      const raw = fs.readFileSync(SCANNER_STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as {
        alertsSentCount?: number;
        tpHitsCount?: number;
        slHitsCount?: number;
        trackedSetups?: Array<[string, TrackedSignalState]>;
        cooldownUntilEpoch?: Array<[string, number]>;
        sentOpenAtMs?: Array<[string, number]>;
        sentAlertKeys?: Array<[string, number]>;
        hitHistory?: HitEventRecord[];
      };
      if (typeof parsed.alertsSentCount === 'number') autoScanner.alertsSentCount = parsed.alertsSentCount;
      if (typeof parsed.tpHitsCount === 'number') autoScanner.tpHitsCount = parsed.tpHitsCount;
      if (typeof parsed.slHitsCount === 'number') autoScanner.slHitsCount = parsed.slHitsCount;
      if (Array.isArray(parsed.trackedSetups)) {
        const minEpoch = Math.floor(nowMs / 1000) - 12 * 3600;
        for (const [k, v] of parsed.trackedSetups) {
          if (v && typeof v.openedEpoch === 'number' && v.openedEpoch >= minEpoch) {
            autoScanner.trackedSetups.set(k, v);
          }
        }
      }
      if (Array.isArray(parsed.cooldownUntilEpoch)) {
        const nowEpoch = Math.floor(nowMs / 1000);
        for (const [k, expEpoch] of parsed.cooldownUntilEpoch) {
          if (typeof expEpoch === 'number' && expEpoch > nowEpoch) {
            autoScanner.cooldownUntilEpoch.set(k, expEpoch);
          }
        }
      }
      if (Array.isArray(parsed.sentOpenAtMs)) {
        for (const [k, exp] of parsed.sentOpenAtMs) {
          if (typeof exp === 'number' && exp > nowMs) autoScanner.sentOpenAtMs.set(k, exp);
        }
      }
      if (Array.isArray(parsed.sentAlertKeys)) {
        for (const [k, exp] of parsed.sentAlertKeys) {
          if (typeof exp === 'number' && exp > nowMs) autoScanner.sentAlertKeys.set(k, exp);
        }
      }
      if (Array.isArray(parsed.hitHistory)) {
        autoScanner.hitHistory = parsed.hitHistory.slice(0, 24);
      }
    } catch {
      // Ignore corrupt or unavailable temp state file
    }
  }

  function persistScannerState() {
    pruneExpiredDedups();
    try {
      const payload = {
        alertsSentCount: autoScanner.alertsSentCount,
        tpHitsCount: autoScanner.tpHitsCount,
        slHitsCount: autoScanner.slHitsCount,
        trackedSetups: Array.from(autoScanner.trackedSetups.entries()),
        cooldownUntilEpoch: Array.from(autoScanner.cooldownUntilEpoch.entries()),
        sentOpenAtMs: Array.from(autoScanner.sentOpenAtMs.entries()).slice(-200),
        sentAlertKeys: Array.from(autoScanner.sentAlertKeys.entries()).slice(-400),
        hitHistory: autoScanner.hitHistory.slice(0, 24),
      };
      fs.writeFileSync(SCANNER_STATE_FILE, JSON.stringify(payload), 'utf8');
    } catch {
      // Ignore write error in read-only environments
    }
  }

  loadPersistedScannerState();

  function computeEma(values: number[], period: number): number {
    if (values.length === 0) return 0;
    const k = 2 / (period + 1);
    let ema = values[0];
    for (let i = 1; i < values.length; i += 1) {
      ema = values[i] * k + ema * (1 - k);
    }
    return ema;
  }

  function computeRsi(closes: number[], period = 14): number {
    if (closes.length < period + 1) return 50;
    let gains = 0;
    let losses = 0;
    const start = closes.length - period;
    for (let i = start; i < closes.length; i += 1) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gains += diff;
      else losses += Math.abs(diff);
    }
    if (losses === 0) return gains === 0 ? 50 : 100;
    const rs = gains / losses;
    return 100 - 100 / (1 + rs);
  }

  function computeAtr(candles: DerivCandle[], period = 14): number {
    if (candles.length < 2) {
      return candles[0]?.close ? candles[0].close * 0.001 : 1;
    }
    const start = Math.max(1, candles.length - period);
    let trSum = 0;
    let count = 0;
    for (let i = start; i < candles.length; i += 1) {
      const cur = candles[i];
      const prev = candles[i - 1];
      trSum += Math.max(
        cur.high - cur.low,
        Math.abs(cur.high - prev.close),
        Math.abs(cur.low - prev.close),
      );
      count += 1;
    }
    const latestClose = candles[candles.length - 1].close;
    return Math.max(trSum / Math.max(count, 1), latestClose * 0.0008);
  }

  function computeRiskTargets(params: {
    code: string;
    side: 'BUY' | 'SELL';
    entryNum: number;
    closedCandles: DerivCandle[];
    atr14: number;
    atrMult: number;
    riskReward: number;
  }): { slNum: number; tp1Num: number; tp2Num: number; riskDist: number } {
    const { code, side, entryNum, closedCandles, atr14, atrMult, riskReward } = params;
    const recentClosed = closedCandles.slice(-10);
    const swingLow = Math.min(...recentClosed.map((c) => c.low));
    const swingHigh = Math.max(...recentClosed.map((c) => c.high));

    const isSpikePair = code.startsWith('BOOM') || code.startsWith('CRASH');
    const minAtrMult = isSpikePair ? Math.max(atrMult, 2.2) : Math.max(atrMult, 1.9);
    const maxAtrMult = 3.2;

    const rawSwingDist =
      side === 'BUY'
        ? Math.max(0, entryNum - swingLow) + atr14 * 0.55
        : Math.max(0, swingHigh - entryNum) + atr14 * 0.55;

    const riskDist = Math.min(Math.max(rawSwingDist, atr14 * minAtrMult), atr14 * maxAtrMult);
    const tp1Dist = riskDist * 0.9;
    const tp2Dist = riskDist * Math.min(Math.max(riskReward * 0.78, 1.5), 1.9);

    if (side === 'BUY') {
      return {
        slNum: entryNum - riskDist,
        tp1Num: entryNum + tp1Dist,
        tp2Num: entryNum + tp2Dist,
        riskDist,
      };
    }
    return {
      slNum: entryNum + riskDist,
      tp1Num: entryNum - tp1Dist,
      tp2Num: entryNum - tp2Dist,
      riskDist,
    };
  }

  function evaluateConfluenceSetup(
    code: string,
    closedCandles: DerivCandle[],
  ): { side: 'BUY' | 'SELL'; score: number; reason: string } | null {
    if (closedCandles.length < 35) return null;
    const closes = closedCandles.map((c) => c.close);
    const prevCloses = closes.slice(0, -3);
    const last = closedCandles[closedCandles.length - 1];
    const prev = closedCandles[closedCandles.length - 2];

    const atr14 = computeAtr(closedCandles, 14);
    const ema9 = computeEma(closes, 9);
    const ema21 = computeEma(closes, 21);
    const ema50 = computeEma(closes.slice(-55), Math.min(50, closes.length));
    const prevEma21 = computeEma(prevCloses, 21);
    const prevEma50 = computeEma(prevCloses.slice(-55), Math.min(50, prevCloses.length));
    const rsi = computeRsi(closes, 14);

    const lastRange = last.high - last.low;
    const lastBody = Math.abs(last.close - last.open);
    if (lastRange <= 0 || lastRange > atr14 * 2.8) return null;
    if (lastBody / lastRange < 0.25) return null;
    if (Math.abs(ema9 - ema21) < atr14 * 0.08) return null;

    const isBullBar = last.close > last.open;
    const isBearBar = last.close < last.open;
    const isBoom = code.startsWith('BOOM');
    const isCrash = code.startsWith('CRASH');
    const distFromEma21 = (last.close - ema21) / atr14;

    if (
      isBullBar &&
      ema9 > ema21 &&
      ema21 > prevEma21 &&
      last.close > ema21 &&
      distFromEma21 <= 1.85 &&
      rsi >= 45 &&
      rsi <= 66
    ) {
      if (isBoom && lastBody > atr14 * 1.8) {
        // Skip exhausted Boom spike bar
      } else if (isCrash && !(ema21 > ema50 && ema50 >= prevEma50)) {
        // Only buy Crash when broader structure is clearly rising
      } else {
        let score = 50;
        const tags = ['EMA9>21', `RSI ${rsi.toFixed(0)}`, 'Bull close'];
        if (ema21 > ema50 && ema50 >= prevEma50) {
          score += 25;
          tags.push('EMA21>50');
        }
        const closeQuality = (last.close - last.low) / lastRange;
        if (closeQuality >= 0.6 && last.close > prev.close) {
          score += 15;
          tags.push('Strong close');
        }
        const nearPullback =
          last.low <= ema9 + atr14 * 0.25 ||
          prev.low <= ema21 + atr14 * 0.25 ||
          distFromEma21 <= 1.25;
        if (nearPullback) {
          score += 10;
          tags.push('Pullback entry');
        }
        if (score >= 80) {
          return { side: 'BUY', score, reason: `Score ${score}/100 · ${tags.join(' · ')}` };
        }
      }
    }

    if (
      isBearBar &&
      ema9 < ema21 &&
      ema21 < prevEma21 &&
      last.close < ema21 &&
      distFromEma21 >= -1.85 &&
      rsi <= 55 &&
      rsi >= 34
    ) {
      if (isCrash && lastBody > atr14 * 1.8) {
        // Skip exhausted Crash spike bar
      } else if (isBoom && !(ema21 < ema50 && ema50 <= prevEma50)) {
        // Only sell Boom when broader structure is clearly falling
      } else {
        let score = 50;
        const tags = ['EMA9<21', `RSI ${rsi.toFixed(0)}`, 'Bear close'];
        if (ema21 < ema50 && ema50 <= prevEma50) {
          score += 25;
          tags.push('EMA21<50');
        }
        const closeQuality = (last.high - last.close) / lastRange;
        if (closeQuality >= 0.6 && last.close < prev.close) {
          score += 15;
          tags.push('Strong close');
        }
        const nearPullback =
          last.high >= ema9 - atr14 * 0.25 ||
          prev.high >= ema21 - atr14 * 0.25 ||
          distFromEma21 >= -1.25;
        if (nearPullback) {
          score += 10;
          tags.push('Pullback entry');
        }
        if (score >= 80) {
          return { side: 'SELL', score, reason: `Score ${score}/100 · ${tags.join(' · ')}` };
        }
      }
    }

    return null;
  }

  function recordHitHistory(event: HitEventRecord) {
    if (autoScanner.hitHistory.some((h) => h.id === event.id)) return;
    autoScanner.hitHistory.unshift(event);
    if (autoScanner.hitHistory.length > 24) {
      autoScanner.hitHistory.length = 24;
    }
  }

  function getTelegramChatIds(): string[] {
    const raw = [process.env.TELEGRAM_CHAT_ID, process.env.TELEGRAM_GROUP_ID]
      .filter((v): v is string => Boolean(v && v.trim()))
      .join(',');
    const parts = raw
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return Array.from(new Set(parts));
  }

  async function sendTelegramHtml(
    htmlText: string,
  ): Promise<{ messageId: number | null; deliveredCount: number }> {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatIds = getTelegramChatIds();
    if (!botToken || chatIds.length === 0) {
      throw new Error(
        'Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in AI Studio Settings -> Secrets to deliver Telegram alerts.',
      );
    }

    const sendToOne = async (chatId: string): Promise<number | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: htmlText,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
          signal: controller.signal,
        });

        const tgData = (await tgResponse.json().catch(() => ({}))) as {
          ok?: boolean;
          description?: string;
          result?: { message_id?: number };
        };

        if (!tgResponse.ok || !tgData.ok) {
          throw new Error(tgData.description || `Telegram API returned HTTP ${tgResponse.status}`);
        }

        return tgData.result?.message_id ?? null;
      } finally {
        clearTimeout(timer);
      }
    };

    const settled = await Promise.allSettled(chatIds.map((id) => sendToOne(id)));
    const fulfilled = settled.filter(
      (r): r is PromiseFulfilledResult<number | null> => r.status === 'fulfilled',
    );
    if (fulfilled.length === 0) {
      const firstRejected = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      throw firstRejected?.reason instanceof Error
        ? firstRejected.reason
        : new Error('Unable to deliver Telegram message to configured chat(s).');
    }

    return {
      messageId: fulfilled[0].value,
      deliveredCount: fulfilled.length,
    };
  }

  function toMt5TfLabel(rawTf?: string): string {
    if (!rawTf) return '';
    const lower = rawTf.trim().toLowerCase();
    const map: Record<string, string> = {
      '1m': 'M1',
      '5m': 'M5',
      '15m': 'M15',
      '30m': 'M30',
      '1h': 'H1',
      '4h': 'H4',
      '1d': 'D1',
    };
    return map[lower] ?? rawTf.trim().toUpperCase();
  }

  function resolveServerTargets(sig: {
    entry: string | number;
    tp: string | number;
    tp1?: string | number;
    tp2?: string | number;
  }): { tp1: string; tp2: string } {
    if (sig.tp1 !== undefined && sig.tp2 !== undefined) {
      return { tp1: String(sig.tp1), tp2: String(sig.tp2) };
    }
    const entryNum = Number(sig.entry);
    const tpNum = Number(sig.tp);
    if (Number.isFinite(entryNum) && Number.isFinite(tpNum)) {
      const tpStr = String(sig.tp);
      const decMatch = tpStr.match(/\.(\d+)/);
      const decimals = decMatch ? decMatch[1].length : 2;
      const mid = (entryNum + tpNum) / 2;
      return {
        tp1: sig.tp1 !== undefined ? String(sig.tp1) : mid.toFixed(decimals),
        tp2: sig.tp2 !== undefined ? String(sig.tp2) : String(sig.tp),
      };
    }
    return {
      tp1: sig.tp1 !== undefined ? String(sig.tp1) : String(sig.tp),
      tp2: sig.tp2 !== undefined ? String(sig.tp2) : String(sig.tp),
    };
  }

  function formatSignalAlertHtml(sig: {
    side: string;
    symbol: string;
    timeframe?: string;
    entry: string | number;
    sl: string | number;
    tp: string | number;
    tp1?: string | number;
    tp2?: string | number;
    hitPrice?: string | number;
    hitLevel?: string;
    status: string;
  }): string {
    const upperStatus = sig.status.toUpperCase();
    const isTp1 = upperStatus.includes('TP 1') || upperStatus.includes('TP1');
    const isTp2 = upperStatus.includes('TP 2') || upperStatus.includes('TP2');
    const isTpHit = isTp1 || isTp2 || upperStatus.includes('TP HIT');
    const isSlHit = upperStatus.includes('SL HIT') || upperStatus === 'SL';
    const isInProfit = upperStatus.includes('IN PROFIT');
    const targets = resolveServerTargets(sig);
    const tf = toMt5TfLabel(sig.timeframe);

    const upperSide = sig.side.toUpperCase();
    const sideTitle =
      upperSide.includes('SELL') || upperSide.includes('PUT')
        ? 'Sell'
        : upperSide.includes('BUY') || upperSide.includes('CALL')
          ? 'Buy'
          : sig.side;

    if (isInProfit) {
      return `<b>${escapeTelegramHtml(sig.symbol)} in Profits 🔥🔥</b>`;
    }

    if (isTpHit) {
      const level = sig.hitLevel || (isTp1 ? 'TP 1' : isTp2 ? 'TP 2' : 'TP 1');
      const price = sig.hitPrice ?? (isTp1 ? targets.tp1 : targets.tp2);
      return [
        '🎯 <b>Successful Signal</b>',
        `📊 ${escapeTelegramHtml(sig.symbol)}`,
        `${escapeTelegramHtml(level)} Hit @ <code>${escapeTelegramHtml(String(price))}</code>`,
      ].join('\n');
    }

    if (isSlHit) {
      const price = sig.hitPrice ?? sig.sl;
      return [
        '❌ <b>SL Triggered</b>',
        `📊 ${escapeTelegramHtml(sig.symbol)}`,
        `SL Hit @ <code>${escapeTelegramHtml(String(price))}</code>`,
      ].join('\n');
    }

    const isSell = upperSide.includes('SELL') || upperSide.includes('PUT');
    const sideEmoji = isSell ? '📈' : '📉';

    const lines = [
      '🔔<b>SIGNALPULSE</b>',
      '',
      `🔮${escapeTelegramHtml(sig.symbol)}`,
    ];
    if (tf) {
      lines.push(`🕛${escapeTelegramHtml(tf)}`);
    }
    lines.push(`${sideEmoji}${escapeTelegramHtml(sideTitle)}`);
    lines.push('');
    lines.push(`🧪TP 1: <code>${escapeTelegramHtml(targets.tp1)}</code>`);
    lines.push(`🧪TP 2: <code>${escapeTelegramHtml(targets.tp2)}</code>`);
    lines.push(`🦠SL: <code>${escapeTelegramHtml(String(sig.sl))}</code>`);
    return lines.join('\n');
  }

  let activeScanPromise: Promise<Array<Record<string, unknown>>> | null = null;

  async function scanDerivAndAutoDispatch(options?: {
    granularity?: number;
    atrMult?: number;
    riskReward?: number;
    allowTelegram?: boolean;
  }): Promise<Array<Record<string, unknown>>> {
    if (activeScanPromise) {
      return activeScanPromise;
    }

    activeScanPromise = (async () => {
      const granularity =
        options?.granularity && ALLOWED_GRANULARITIES.has(options.granularity)
          ? options.granularity
          : autoScanner.granularity;
      const timeframeLabel = ALLOWED_GRANULARITIES.get(granularity) ?? 'M5';
      const atrMult =
        options?.atrMult && Number.isFinite(options.atrMult)
          ? Math.min(Math.max(options.atrMult, 0.5), 5.0)
          : autoScanner.atrMult;
      const riskReward =
        options?.riskReward && Number.isFinite(options.riskReward)
          ? Math.min(Math.max(options.riskReward, 0.5), 10.0)
          : autoScanner.riskReward;

      const seriesList = await fetchDerivCandlesViaWs(TRACKED_DERIV_SYMBOLS, granularity);
      const telegramReady = Boolean(
        process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
      );
      const shouldDispatchTelegram = Boolean(
        (options?.allowTelegram ?? autoScanner.enabled) && autoScanner.enabled && telegramReady,
      );

      const outputSignals: Array<Record<string, unknown>> = [];

      for (const s of seriesList) {
        if (s.candles.length < 36) continue;
        const candles = s.candles;
        const latest = candles[candles.length - 1];
        const closedCandles = candles.slice(0, -1);
        const atr14 = computeAtr(closedCandles, 14);

        const setupKey = `${s.code}:${granularity}`;
        let tracked = autoScanner.trackedSetups.get(setupKey);

        // Expire stale setups older than 18 candles that haven't resolved
        if (
          tracked &&
          (tracked.status === 'OPEN' || tracked.status === 'IN PROFITS') &&
          latest.epoch - tracked.openedEpoch >= granularity * 18
        ) {
          autoScanner.trackedSetups.delete(setupKey);
          tracked = undefined;
        }

        if (
          tracked &&
          (tracked.status === 'OPEN' || tracked.status === 'IN PROFITS' || tracked.status === 'TP 1 HIT')
        ) {
          const candlesSinceOpen = candles.filter((c) => c.epoch >= tracked!.openedEpoch);
          const checkSet = candlesSinceOpen.length > 0 ? candlesSinceOpen : [latest];

          const profitThresholdDist = Math.abs(tracked.tp1Num - tracked.entryNum) * 0.18;
          const profitTargetNum =
            tracked.side === 'BUY'
              ? tracked.entryNum + profitThresholdDist
              : tracked.entryNum - profitThresholdDist;

          let sawInProfit = false;
          let sawTp1 = tracked.alertedTp1 || tracked.status === 'TP 1 HIT';
          let sawTp2 = false;
          let sawSl = false;
          let hitBreakevenAfterTp1 = false;
          let inProfitEpoch = latest.epoch;
          let tp1Epoch = latest.epoch;
          let tp2Epoch = latest.epoch;
          let slEpoch = latest.epoch;

          for (const c of checkSet) {
            const cInProfit =
              tracked.side === 'BUY' ? c.high >= profitTargetNum : c.low <= profitTargetNum;
            const cTp2 =
              tracked.side === 'BUY' ? c.high >= tracked.tp2Num : c.low <= tracked.tp2Num;
            const cTp1 =
              tracked.side === 'BUY' ? c.high >= tracked.tp1Num : c.low <= tracked.tp1Num;
            const activeSlNum = sawTp1 ? tracked.entryNum : tracked.slNum;
            const cSl =
              tracked.side === 'BUY' ? c.low <= activeSlNum : c.high >= activeSlNum;

            if (cInProfit && !sawInProfit) {
              sawInProfit = true;
              inProfitEpoch = c.epoch;
            }
            if (cTp1 && !sawTp1) {
              sawTp1 = true;
              tp1Epoch = c.epoch;
            }
            if (cTp2 && !sawTp2) {
              sawTp2 = true;
              tp2Epoch = c.epoch;
              break;
            }
            if (cSl) {
              if (sawTp1) {
                hitBreakevenAfterTp1 = true;
              } else if (!sawSl) {
                sawSl = true;
                slEpoch = c.epoch;
              }
              break;
            }
          }

          if (sawInProfit && !sawTp1 && !sawSl && !tracked.alertedInProfit) {
            const profitIso = new Date(inProfitEpoch * 1000).toISOString();
            const profitPriceStr = profitTargetNum.toFixed(s.decimals);
            tracked.status = 'IN PROFITS';
            tracked.hitLevel = 'In Profits';
            tracked.hitPrice = profitPriceStr;
            tracked.timestamp = profitIso;
            tracked.notes = `${tracked.symbol} running in profits (${timeframeLabel}).`;

            const inProfitKey = `${tracked.id}:IN PROFITS`;
            const alreadySentInProfit = (autoScanner.sentAlertKeys.get(inProfitKey) ?? 0) > Date.now();
            if (shouldDispatchTelegram && !alreadySentInProfit) {
              try {
                await sendTelegramHtml(
                  formatSignalAlertHtml({
                    side: tracked.side,
                    symbol: tracked.symbol,
                    timeframe: tracked.timeframe,
                    entry: tracked.entry,
                    sl: tracked.sl,
                    tp: tracked.tp,
                    tp1: tracked.tp1,
                    tp2: tracked.tp2,
                    hitLevel: 'In Profits',
                    hitPrice: profitPriceStr,
                    status: 'IN PROFITS',
                  }),
                );
                autoScanner.sentAlertKeys.set(inProfitKey, Date.now() + 6 * 3600_000);
                tracked.alertedInProfit = true;
                autoScanner.alertsSentCount += 1;
                autoScanner.lastDispatchError = null;
              } catch (err) {
                autoScanner.lastDispatchError =
                  err instanceof Error ? err.message : 'Telegram in-profits alert failed.';
              }
            } else {
              tracked.alertedInProfit = true;
            }
          }

          if (sawTp1 && !tracked.alertedTp1) {
            const tp1Iso = new Date(tp1Epoch * 1000).toISOString();
            tracked.status = 'TP 1 HIT';
            tracked.hitLevel = 'TP 1';
            tracked.hitPrice = tracked.tp1;
            tracked.timestamp = tp1Iso;
            tracked.notes = `TP 1 hit at ${tracked.tp1} (${timeframeLabel}).`;

            recordHitHistory({
              id: `${tracked.id}-tp1`,
              side: tracked.side,
              symbol: tracked.symbol,
              entry: tracked.entry,
              sl: tracked.sl,
              tp: tracked.tp,
              tp1: tracked.tp1,
              tp2: tracked.tp2,
              hitPrice: tracked.tp1,
              hitLevel: 'TP 1',
              status: 'TP 1 HIT',
              market: tracked.market,
              timeframe: tracked.timeframe,
              timestamp: tp1Iso,
              notes: tracked.notes,
            });

            const tp1Key = `${tracked.id}:TP 1 HIT`;
            const alreadySentTp1 = (autoScanner.sentAlertKeys.get(tp1Key) ?? 0) > Date.now();
            if (shouldDispatchTelegram && !alreadySentTp1) {
              try {
                await sendTelegramHtml(
                  formatSignalAlertHtml({
                    side: tracked.side,
                    symbol: tracked.symbol,
                    timeframe: tracked.timeframe,
                    entry: tracked.entry,
                    sl: tracked.sl,
                    tp: tracked.tp,
                    tp1: tracked.tp1,
                    tp2: tracked.tp2,
                    hitLevel: 'TP 1',
                    hitPrice: tracked.tp1,
                    status: 'TP 1 HIT',
                  }),
                );
                autoScanner.sentAlertKeys.set(tp1Key, Date.now() + 6 * 3600_000);
                tracked.alertedTp1 = true;
                autoScanner.alertsSentCount += 1;
                autoScanner.tpHitsCount += 1;
                autoScanner.lastDispatchError = null;
              } catch (err) {
                autoScanner.lastDispatchError =
                  err instanceof Error ? err.message : 'Telegram TP 1 alert failed.';
              }
            } else {
              tracked.alertedTp1 = true;
              if (!alreadySentTp1) autoScanner.tpHitsCount += 1;
            }
          }

          if (sawTp2 && !tracked.alertedClose) {
            const tp2Iso = new Date(tp2Epoch * 1000).toISOString();
            tracked.status = 'TP 2 HIT';
            tracked.hitLevel = 'TP 2';
            tracked.hitPrice = tracked.tp2;
            tracked.timestamp = tp2Iso;
            tracked.notes = `TP 2 hit at ${tracked.tp2} (${timeframeLabel}).`;

            recordHitHistory({
              id: `${tracked.id}-tp2`,
              side: tracked.side,
              symbol: tracked.symbol,
              entry: tracked.entry,
              sl: tracked.sl,
              tp: tracked.tp,
              tp1: tracked.tp1,
              tp2: tracked.tp2,
              hitPrice: tracked.tp2,
              hitLevel: 'TP 2',
              status: 'TP 2 HIT',
              market: tracked.market,
              timeframe: tracked.timeframe,
              timestamp: tp2Iso,
              notes: tracked.notes,
            });

            const tp2Key = `${tracked.id}:TP 2 HIT`;
            const alreadySentTp2 = (autoScanner.sentAlertKeys.get(tp2Key) ?? 0) > Date.now();
            if (shouldDispatchTelegram && !alreadySentTp2) {
              try {
                await sendTelegramHtml(
                  formatSignalAlertHtml({
                    side: tracked.side,
                    symbol: tracked.symbol,
                    timeframe: tracked.timeframe,
                    entry: tracked.entry,
                    sl: tracked.sl,
                    tp: tracked.tp,
                    tp1: tracked.tp1,
                    tp2: tracked.tp2,
                    hitLevel: 'TP 2',
                    hitPrice: tracked.tp2,
                    status: 'TP 2 HIT',
                  }),
                );
                autoScanner.sentAlertKeys.set(tp2Key, Date.now() + 6 * 3600_000);
                tracked.alertedClose = true;
                autoScanner.alertsSentCount += 1;
                autoScanner.tpHitsCount += 1;
                autoScanner.lastDispatchError = null;
              } catch (err) {
                autoScanner.lastDispatchError =
                  err instanceof Error ? err.message : 'Telegram TP 2 alert failed.';
              }
            } else {
              tracked.alertedClose = true;
              if (!alreadySentTp2) autoScanner.tpHitsCount += 1;
            }
          } else if (sawSl && !tracked.alertedClose) {
            const slIso = new Date(slEpoch * 1000).toISOString();
            tracked.status = 'SL HIT';
            tracked.hitLevel = 'SL';
            tracked.hitPrice = tracked.sl;
            tracked.timestamp = slIso;
            tracked.notes = `Stop Loss hit at ${tracked.sl} (${timeframeLabel}).`;

            recordHitHistory({
              id: `${tracked.id}-sl`,
              side: tracked.side,
              symbol: tracked.symbol,
              entry: tracked.entry,
              sl: tracked.sl,
              tp: tracked.tp,
              tp1: tracked.tp1,
              tp2: tracked.tp2,
              hitPrice: tracked.sl,
              hitLevel: 'SL',
              status: 'SL HIT',
              market: tracked.market,
              timeframe: tracked.timeframe,
              timestamp: slIso,
              notes: tracked.notes,
            });

            const slKey = `${tracked.id}:SL HIT`;
            const alreadySentSl = (autoScanner.sentAlertKeys.get(slKey) ?? 0) > Date.now();
            if (shouldDispatchTelegram && !alreadySentSl) {
              try {
                await sendTelegramHtml(
                  formatSignalAlertHtml({
                    side: tracked.side,
                    symbol: tracked.symbol,
                    timeframe: tracked.timeframe,
                    entry: tracked.entry,
                    sl: tracked.sl,
                    tp: tracked.tp,
                    tp1: tracked.tp1,
                    tp2: tracked.tp2,
                    hitLevel: 'SL',
                    hitPrice: tracked.sl,
                    status: 'SL HIT',
                  }),
                );
                autoScanner.sentAlertKeys.set(slKey, Date.now() + 6 * 3600_000);
                tracked.alertedClose = true;
                autoScanner.alertsSentCount += 1;
                autoScanner.slHitsCount += 1;
                autoScanner.lastDispatchError = null;
              } catch (err) {
                autoScanner.lastDispatchError =
                  err instanceof Error ? err.message : 'Telegram SL alert failed.';
              }
            } else {
              tracked.alertedClose = true;
              if (!alreadySentSl) autoScanner.slHitsCount += 1;
            }
          }

          if (hitBreakevenAfterTp1 && !sawTp2) {
            tracked.alertedClose = true;
            autoScanner.cooldownUntilEpoch.set(setupKey, latest.epoch + granularity * 2);
            autoScanner.trackedSetups.delete(setupKey);
          }

          if (tracked.alertedClose || tracked.status === 'SL HIT' || tracked.status === 'TP 2 HIT') {
            autoScanner.cooldownUntilEpoch.set(setupKey, latest.epoch + granularity * 2);
          }
        } else {
          const cooldownUntil = autoScanner.cooldownUntilEpoch.get(setupKey) ?? 0;
          if (latest.epoch < cooldownUntil) {
            autoScanner.skippedChoppyCount += 1;
            continue;
          }

          const candidate = evaluateConfluenceSetup(s.code, closedCandles);
          if (!candidate) {
            autoScanner.skippedChoppyCount += 1;
            continue;
          }

          const lastClosed = closedCandles[closedCandles.length - 1];
          // Do not enter if current forming candle already jumped too far past signal close
          if (Math.abs(latest.close - lastClosed.close) > atr14 * 1.1) {
            autoScanner.skippedChoppyCount += 1;
            continue;
          }

          const side: 'BUY' | 'SELL' = candidate.side;
          const entryNum = latest.close;
          const { slNum, tp1Num, tp2Num } = computeRiskTargets({
            code: s.code,
            side,
            entryNum,
            closedCandles,
            atr14,
            atrMult,
            riskReward,
          });
          const setupId = `deriv-live-${s.code}-${granularity}-${latest.epoch}`;

          tracked = {
            id: setupId,
            code: s.code,
            side,
            symbol: s.symbol,
            entry: entryNum.toFixed(s.decimals),
            sl: slNum.toFixed(s.decimals),
            tp: tp2Num.toFixed(s.decimals),
            tp1: tp1Num.toFixed(s.decimals),
            tp2: tp2Num.toFixed(s.decimals),
            entryNum,
            slNum,
            tp1Num,
            tp2Num,
            status: 'OPEN',
            market: s.code.startsWith('frx') ? 'Deriv FX & Metals' : 'Deriv Synthetics',
            timeframe: timeframeLabel,
            timestamp: new Date().toISOString(),
            notes: `${candidate.reason} · Swing SL · TP1 0.9R / TP2 1.7R`,
            alertedOpen: false,
            alertedInProfit: false,
            alertedTp1: false,
            alertedClose: false,
            openedEpoch: latest.epoch,
          };
          autoScanner.trackedSetups.set(setupKey, tracked);

          const openSignalKey = `${tracked.id}:OPEN`;
          const openSymbolGuardKey = `${tracked.symbol}:${tracked.timeframe}:${tracked.side}`;
          const nowMs = Date.now();
          const openCooldownMs = Math.max(granularity * 6, 1800) * 1000;
          const alreadyDispatchedOpen =
            (autoScanner.sentAlertKeys.get(openSignalKey) ?? 0) > nowMs ||
            (autoScanner.sentOpenAtMs.get(openSymbolGuardKey) ?? 0) > nowMs;

          if (shouldDispatchTelegram && !alreadyDispatchedOpen) {
            try {
              await sendTelegramHtml(
                formatSignalAlertHtml({
                  side: tracked.side,
                  symbol: tracked.symbol,
                  timeframe: tracked.timeframe,
                  entry: tracked.entry,
                  sl: tracked.sl,
                  tp: tracked.tp,
                  tp1: tracked.tp1,
                  tp2: tracked.tp2,
                  status: tracked.status,
                }),
              );
              autoScanner.sentAlertKeys.set(openSignalKey, nowMs + 6 * 3600_000);
              autoScanner.sentOpenAtMs.set(openSymbolGuardKey, nowMs + openCooldownMs);
              tracked.alertedOpen = true;
              autoScanner.alertsSentCount += 1;
              autoScanner.lastDispatchError = null;
            } catch (err) {
              autoScanner.lastDispatchError =
                err instanceof Error ? err.message : 'Telegram auto-dispatch failed.';
            }
          } else if (alreadyDispatchedOpen) {
            tracked.alertedOpen = true;
          }
        }

        outputSignals.push({
          id: tracked.id,
          side: tracked.side,
          symbol: tracked.symbol,
          entry: tracked.entry,
          sl: tracked.sl,
          tp: tracked.tp,
          tp1: tracked.tp1,
          tp2: tracked.tp2,
          hitPrice: tracked.hitPrice,
          hitLevel: tracked.hitLevel,
          status: tracked.status,
          market: tracked.market,
          timeframe: tracked.timeframe,
          timestamp: tracked.timestamp,
          notes: tracked.notes,
        });
      }

      // Include recent real TP 1 / TP 2 / SL hit updates so closed outcomes stay visible
      const existingIds = new Set(outputSignals.map((o) => String(o.id)));
      const merged: Array<Record<string, unknown>> = [
        ...autoScanner.hitHistory
          .filter((h) => !existingIds.has(h.id))
          .map((h) => ({ ...h })),
        ...outputSignals,
      ];

      autoScanner.lastScanAt = new Date().toISOString();
      persistScannerState();
      return merged;
    })().finally(() => {
      activeScanPromise = null;
    });

    return activeScanPromise!;
  }

  // Server-side background automatic scan loop (every 20s)
  setTimeout(() => {
    if (autoScanner.enabled && !autoScanner.isScanning) {
      autoScanner.isScanning = true;
      scanDerivAndAutoDispatch()
        .catch(() => {
          // ignore startup background failure
        })
        .finally(() => {
          autoScanner.isScanning = false;
        });
    }
  }, 2500);

  setInterval(() => {
    if (!autoScanner.enabled || autoScanner.isScanning) return;
    autoScanner.isScanning = true;
    scanDerivAndAutoDispatch()
      .catch(() => {
        // ignore transient interval network error
      })
      .finally(() => {
        autoScanner.isScanning = false;
      });
  }, autoScanner.intervalSeconds * 1000);

  app.get('/api/auto-scanner/status', (_req, res) => {
    res.json({
      enabled: autoScanner.enabled,
      intervalSeconds: autoScanner.intervalSeconds,
      granularity: autoScanner.granularity,
      lastScanAt: autoScanner.lastScanAt,
      alertsSentCount: autoScanner.alertsSentCount,
      tpHitsCount: autoScanner.tpHitsCount,
      slHitsCount: autoScanner.slHitsCount,
      skippedChoppyCount: autoScanner.skippedChoppyCount,
      lastDispatchError: autoScanner.lastDispatchError,
      derivConfigured: Boolean(
        process.env.DERIV_API_TOKEN?.trim() && process.env.DERIV_APP_ID?.trim(),
      ),
      telegramConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim(),
      ),
      serverManaged: true,
    });
  });

  app.post('/api/auto-scanner/toggle', (req, res) => {
    const enabled = Boolean((req.body as { enabled?: unknown })?.enabled);
    autoScanner.enabled = enabled;
    res.json({
      enabled: autoScanner.enabled,
      intervalSeconds: autoScanner.intervalSeconds,
      alertsSentCount: autoScanner.alertsSentCount,
    });
  });

  app.post('/api/auto-scanner/run-now', async (req, res) => {
    const body = (req.body ?? {}) as { granularity?: unknown; atrMult?: unknown; rr?: unknown };
    const reqGran = Number(body.granularity);
    if (ALLOWED_GRANULARITIES.has(reqGran)) {
      autoScanner.granularity = reqGran;
    }
    try {
      const signals = await scanDerivAndAutoDispatch({
        granularity: autoScanner.granularity,
        atrMult: Number.isFinite(Number(body.atrMult)) ? Number(body.atrMult) : undefined,
        riskReward: Number.isFinite(Number(body.rr)) ? Number(body.rr) : undefined,
      });
      res.json({
        signals,
        fetchedAt: autoScanner.lastScanAt ?? new Date().toISOString(),
        alertsSentCount: autoScanner.alertsSentCount,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to run automatic scan.',
      });
    }
  });

  app.get('/api/deriv/market-feed', async (req, res) => {
    const rawGranularity = Number.parseInt(String(req.query.granularity ?? '300'), 10);
    const granularity = ALLOWED_GRANULARITIES.has(rawGranularity) ? rawGranularity : 300;
    autoScanner.granularity = granularity;

    const rawAtrMult = Number.parseFloat(String(req.query.atrMult ?? '2.0'));
    const atrMult = Number.isFinite(rawAtrMult) ? Math.min(Math.max(rawAtrMult, 1.0), 5.0) : 2.0;

    const rawRr = Number.parseFloat(String(req.query.rr ?? '2'));
    const riskReward = Number.isFinite(rawRr) ? Math.min(Math.max(rawRr, 0.5), 10.0) : 2.0;

    try {
      const signals = await scanDerivAndAutoDispatch({ granularity, atrMult, riskReward });
      res.json({
        signals,
        fetchedAt: autoScanner.lastScanAt ?? new Date().toISOString(),
        source: 'deriv-live-ws',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch live Deriv market feed.',
      });
    }
  });

  app.post('/api/telegram/send', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const symbol = typeof body.symbol === 'string' ? body.symbol.trim().slice(0, 64) : '';
    const side = typeof body.side === 'string' ? body.side.trim().slice(0, 16) : '';
    const entry = body.entry !== undefined ? String(body.entry).slice(0, 32) : '—';
    const sl = body.sl !== undefined ? String(body.sl).slice(0, 32) : '—';
    const tp = body.tp !== undefined ? String(body.tp).slice(0, 32) : '—';
    const tp1 = body.tp1 !== undefined ? String(body.tp1).slice(0, 32) : undefined;
    const tp2 = body.tp2 !== undefined ? String(body.tp2).slice(0, 32) : undefined;
    const hitPrice = body.hitPrice !== undefined ? String(body.hitPrice).slice(0, 32) : undefined;
    const hitLevel = typeof body.hitLevel === 'string' ? body.hitLevel.trim().slice(0, 16) : undefined;
    const status = typeof body.status === 'string' ? body.status.trim().slice(0, 24) : 'OPEN';
    const timeframe = typeof body.timeframe === 'string' ? body.timeframe.trim().slice(0, 16) : '';
    const signalId = typeof body.id === 'string' ? body.id.trim().slice(0, 128) : '';
    const isAuto = body.auto === true;

    if (!symbol || !side) {
      res.status(400).json({ error: 'Signal symbol and side are required.' });
      return;
    }

    if (isAuto) {
      pruneExpiredDedups();
      const nowMs = Date.now();
      const upperStatus = status.toUpperCase();
      const idKey = signalId ? `${signalId}:${upperStatus}` : '';
      const openGuardKey = `${symbol}:${timeframe}:${side}`;
      const isDuplicate =
        (idKey && (autoScanner.sentAlertKeys.get(idKey) ?? 0) > nowMs) ||
        (upperStatus === 'OPEN' && (autoScanner.sentOpenAtMs.get(openGuardKey) ?? 0) > nowMs);
      if (isDuplicate) {
        res.json({ ok: true, deduplicated: true });
        return;
      }
      if (idKey) autoScanner.sentAlertKeys.set(idKey, nowMs + 6 * 3600_000);
      if (upperStatus === 'OPEN') autoScanner.sentOpenAtMs.set(openGuardKey, nowMs + 30 * 60_000);
      persistScannerState();
    }

    try {
      const result = await sendTelegramHtml(
        formatSignalAlertHtml({
          side,
          symbol,
          timeframe,
          entry,
          sl,
          tp,
          tp1,
          tp2,
          hitPrice,
          hitLevel,
          status,
        }),
      );
      autoScanner.alertsSentCount += 1;
      autoScanner.lastDispatchError = null;
      persistScannerState();
      res.json({
        ok: true,
        messageId: result.messageId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to send Telegram alert.';
      const statusCode = message.includes('Settings -> Secrets') ? 503 : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/telegram/test', async (_req, res) => {
    try {
      const result = await sendTelegramHtml(
        [
          '<b>SignalPulse Test Alert</b>',
          'Telegram bot delivery from SignalPulse is active and ready for live signals &amp; TP 1 / TP 2 / SL hit alerts.',
        ].join('\n'),
      );
      res.json({
        ok: true,
        messageId: result.messageId,
        deliveredCount: result.deliveredCount,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to send test Telegram alert.';
      const statusCode = message.includes('Settings -> Secrets') ? 503 : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/telegram/broadcast', async (req, res) => {
    const body = (req.body ?? {}) as { signals?: unknown };
    const list = Array.isArray(body.signals) ? body.signals.slice(0, 12) : [];
    if (list.length === 0) {
      res.status(400).json({ error: 'No signals provided to broadcast.' });
      return;
    }

    const blocks = list
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((s) =>
        formatSignalAlertHtml({
          symbol: String(s.symbol ?? '').slice(0, 64),
          side: String(s.side ?? '').toUpperCase().slice(0, 16),
          timeframe: s.timeframe ? String(s.timeframe).slice(0, 16) : undefined,
          entry: String(s.entry ?? '—').slice(0, 32),
          sl: String(s.sl ?? '—').slice(0, 32),
          tp: String(s.tp ?? '—').slice(0, 32),
          tp1: s.tp1 !== undefined ? String(s.tp1).slice(0, 32) : undefined,
          tp2: s.tp2 !== undefined ? String(s.tp2).slice(0, 32) : undefined,
          hitPrice: s.hitPrice !== undefined ? String(s.hitPrice).slice(0, 32) : undefined,
          hitLevel: typeof s.hitLevel === 'string' ? s.hitLevel.slice(0, 16) : undefined,
          status: String(s.status ?? 'OPEN').slice(0, 24),
        }),
      );

    if (blocks.length === 0) {
      res.status(400).json({ error: 'No valid signals to broadcast.' });
      return;
    }

    try {
      const result = await sendTelegramHtml(blocks.join('\n\n──────────\n\n'));
      res.json({
        ok: true,
        sentCount: blocks.length,
        deliveredCount: result.deliveredCount,
        messageId: result.messageId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to send Telegram broadcast.';
      const statusCode = message.includes('Settings -> Secrets') ? 503 : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.get('/api/sample-feed', (_req, res) => {
    const now = Date.now();
    const sampleSignals = [
      {
        id: 'sp-crash1000-01',
        side: 'SELL',
        symbol: 'Crash 1000 Index',
        entry: '85530',
        sl: '85586',
        tp1: '85478',
        tp2: '85422',
        tp: '85422',
        status: 'OPEN',
        market: 'Deriv Synthetics',
        timeframe: 'M5',
        timestamp: new Date(now - 2 * 60_000).toISOString(),
        notes: 'Closed M5 resistance rejection setup.',
      },
      {
        id: 'sp-crash1000-profit',
        side: 'SELL',
        symbol: 'Crash 1000 Index',
        entry: '85530',
        sl: '85586',
        tp1: '85478',
        tp2: '85422',
        tp: '85422',
        hitLevel: 'In Profits',
        hitPrice: '85502',
        status: 'IN PROFITS',
        market: 'Deriv Synthetics',
        timeframe: 'M5',
        timestamp: new Date(now - 60_000).toISOString(),
        notes: 'Crash 1000 Index in Profits 🔥🔥',
      },
      {
        id: 'sp-boom500-01',
        side: 'BUY',
        symbol: 'Boom 500 Index',
        entry: '6412',
        sl: '6382',
        tp1: '6435',
        tp2: '6451',
        tp: '6451',
        status: 'OPEN',
        market: 'Deriv Synthetics',
        timeframe: 'M5',
        timestamp: new Date(now - 4 * 60_000).toISOString(),
        notes: 'Spike detector buy zone aligned on M5.',
      },
      {
        id: 'sp-crash500-tp1',
        side: 'SELL',
        symbol: 'Crash 500 Index',
        entry: '3072',
        sl: '3088',
        tp1: '3057',
        tp2: '3050',
        tp: '3050',
        hitLevel: 'TP 1',
        hitPrice: '3057',
        status: 'TP 1 HIT',
        market: 'Deriv Synthetics',
        timeframe: 'M5',
        timestamp: new Date(now - 7 * 60_000).toISOString(),
        notes: 'First target reached cleanly.',
      },
      {
        id: 'sp-crash500-tp2',
        side: 'SELL',
        symbol: 'Crash 500 Index',
        entry: '3072',
        sl: '3088',
        tp1: '3057',
        tp2: '3050',
        tp: '3050',
        hitLevel: 'TP 2',
        hitPrice: '3050',
        status: 'TP 2 HIT',
        market: 'Deriv Synthetics',
        timeframe: 'M5',
        timestamp: new Date(now - 3 * 60_000).toISOString(),
        notes: 'Full target hit.',
      },
      {
        id: 'sp-crash1000-tp1',
        side: 'SELL',
        symbol: 'Crash 1000 Index',
        entry: '5554',
        sl: '5572',
        tp1: '5537',
        tp2: '5527',
        tp: '5527',
        hitLevel: 'TP 1',
        hitPrice: '5537',
        status: 'TP 1 HIT',
        market: 'Deriv Synthetics',
        timeframe: 'M15',
        timestamp: new Date(now - 14 * 60_000).toISOString(),
        notes: 'TP 1 reached on drop.',
      },
      {
        id: 'sp-crash1000-tp2',
        side: 'SELL',
        symbol: 'Crash 1000 Index',
        entry: '5554',
        sl: '5572',
        tp1: '5537',
        tp2: '5527',
        tp: '5527',
        hitLevel: 'TP 2',
        hitPrice: '5527',
        status: 'TP 2 HIT',
        market: 'Deriv Synthetics',
        timeframe: 'M15',
        timestamp: new Date(now - 5 * 60_000).toISOString(),
        notes: 'TP 2 completed.',
      },
      {
        id: 'sp-v75-06',
        side: 'BUY',
        symbol: 'Volatility 75 Index',
        entry: '248910.45',
        sl: '246400.00',
        tp1: '251850.00',
        tp2: '254800.00',
        tp: '254800.00',
        status: 'OPEN',
        market: 'Deriv Synthetics',
        timeframe: 'M15',
        timestamp: new Date(now - 8 * 60_000).toISOString(),
        notes: 'Break & retest above intraday demand zone.',
      },
    ];

    res.json({
      signals: sampleSignals,
      fetchedAt: new Date().toISOString(),
      source: 'sample-mt5-deriv-feed',
    });
  });

  app.get('/api/feed', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Set your JSON Signals URL in Settings first.' });
      return;
    }

    try {
      const decoded = await fetchExternalJsonWithValidation(rawUrl);
      const signals = normalizeSignals(decoded);
      res.json({
        signals,
        fetchedAt: new Date().toISOString(),
        source: rawUrl,
      });
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? 'Request timed out after 10 seconds.'
          : error instanceof Error
            ? error.message
            : 'Unable to fetch signals feed.';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SignalPulse server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SignalPulse server:', err);
  process.exit(1);
});
