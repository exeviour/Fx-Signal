export interface ApiReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiRes {
  status: (code: number) => ApiRes;
  json: (payload: unknown) => void;
}

export interface DerivCandle {
  epoch: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export const FETCH_TIMEOUT_MS = 10_000;

export const ALLOWED_GRANULARITIES = new Map<number, string>([
  [60, 'M1'],
  [300, 'M5'],
  [900, 'M15'],
  [1800, 'M30'],
  [3600, 'H1'],
  [14400, 'H4'],
]);

export const TRACKED_DERIV_SYMBOLS = [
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

export function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getTelegramChatIds(): string[] {
  const raw = [process.env.TELEGRAM_CHAT_ID, process.env.TELEGRAM_GROUP_ID]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(',');
  const parts = raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(parts));
}

export function getIntegrationsStatus() {
  return {
    derivConfigured: Boolean(
      process.env.DERIV_API_TOKEN?.trim() && process.env.DERIV_APP_ID?.trim(),
    ),
    telegramConfigured: Boolean(
      process.env.TELEGRAM_BOT_TOKEN?.trim() && getTelegramChatIds().length > 0,
    ),
  };
}

export async function sendTelegramHtml(
  htmlText: string,
): Promise<{ messageId: number | null; deliveredCount: number }> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatIds = getTelegramChatIds();
  if (!botToken || chatIds.length === 0) {
    throw new Error(
      'Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in your host Environment Variables (AI Studio Settings -> Secrets or Vercel Project Settings -> Environment Variables).',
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

export function toMt5TfLabel(rawTf?: string): string {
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

export function resolveTargets(sig: {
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

export function formatSignalAlertHtml(sig: {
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
  const targets = resolveTargets(sig);
  const tf = toMt5TfLabel(sig.timeframe);

  const upperSide = sig.side.toUpperCase();
  const sideTitle =
    upperSide.includes('SELL') || upperSide.includes('PUT')
      ? 'Sell'
      : upperSide.includes('BUY') || upperSide.includes('CALL')
        ? 'Buy'
        : sig.side;

  if (isInProfit) {
    const lines = [`<b>${escapeTelegramHtml(sig.symbol)} in Profits 🔥🔥</b>`];
    lines.push(
      tf
        ? `📶 ${escapeTelegramHtml(sideTitle)} · 🕛 ${escapeTelegramHtml(tf)}`
        : `📶 ${escapeTelegramHtml(sideTitle)}`,
    );
    lines.push(`🎯 TP 1: <code>${escapeTelegramHtml(targets.tp1)}</code>`);
    return lines.join('\n');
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

  const lines = [
    '🔔 <b>SIGNALPULSE</b>',
    '',
    `📊 ${escapeTelegramHtml(sig.symbol)}`,
  ];
  if (tf) lines.push(`🕛 ${escapeTelegramHtml(tf)}`);
  lines.push(`📶 ${escapeTelegramHtml(sideTitle)}`);
  lines.push('');
  lines.push(`🎯 TP 1: <code>${escapeTelegramHtml(targets.tp1)}</code>`);
  lines.push(`🎯 TP 2: <code>${escapeTelegramHtml(targets.tp2)}</code>`);
  lines.push(`❌ SL: <code>${escapeTelegramHtml(String(sig.sl))}</code>`);
  return lines.join('\n');
}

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
  return 100 - 100 / (1 + gains / losses);
}

export function evaluateConfluenceSetup(
  code: string,
  closedCandles: DerivCandle[],
): { side: 'BUY' | 'SELL'; score: number; reason: string } | null {
  if (closedCandles.length < 30) return null;
  const closes = closedCandles.map((c) => c.close);
  const last = closedCandles[closedCandles.length - 1];
  const prev = closedCandles[closedCandles.length - 2];

  const ema9 = computeEma(closes, 9);
  const ema21 = computeEma(closes, 21);
  const ema50 = computeEma(closes.slice(-55), Math.min(50, closes.length));
  const rsi = computeRsi(closes, 14);
  const isBullBar = last.close > last.open;
  const isBearBar = last.close < last.open;

  if (code.startsWith('BOOM')) {
    let score = 0;
    const tags: string[] = [];
    if (rsi <= 46) {
      score += 35;
      tags.push(`RSI ${rsi.toFixed(0)} pullback`);
    } else if (rsi <= 62 && ema9 > ema21) {
      score += 25;
      tags.push(`RSI ${rsi.toFixed(0)} momentum`);
    } else if (rsi > 70) {
      return null;
    }
    if (ema9 > ema21) {
      score += 25;
      tags.push('EMA9>21');
    }
    if (last.close > ema50) {
      score += 15;
      tags.push('>EMA50');
    }
    if (isBullBar && last.close >= prev.close) {
      score += 25;
      tags.push('Bull close');
    }
    return score >= 70
      ? { side: 'BUY', score, reason: `Score ${score}/100 · ${tags.join(' · ')}` }
      : null;
  }

  if (code.startsWith('CRASH')) {
    let score = 0;
    const tags: string[] = [];
    if (rsi >= 54) {
      score += 35;
      tags.push(`RSI ${rsi.toFixed(0)} rally`);
    } else if (rsi >= 38 && ema9 < ema21) {
      score += 25;
      tags.push(`RSI ${rsi.toFixed(0)} momentum`);
    } else if (rsi < 30) {
      return null;
    }
    if (ema9 < ema21) {
      score += 25;
      tags.push('EMA9<21');
    }
    if (last.close < ema50) {
      score += 15;
      tags.push('<EMA50');
    }
    if (isBearBar && last.close <= prev.close) {
      score += 25;
      tags.push('Bear close');
    }
    return score >= 70
      ? { side: 'SELL', score, reason: `Score ${score}/100 · ${tags.join(' · ')}` }
      : null;
  }

  if (ema9 > ema21 && isBullBar && rsi >= 42 && rsi <= 68) {
    let score = 50;
    const tags = ['EMA9>21', `RSI ${rsi.toFixed(0)}`, 'Bull close'];
    if (ema21 > ema50) {
      score += 25;
      tags.push('EMA21>50');
    }
    if (last.close > prev.high) {
      score += 20;
      tags.push('Break high');
    } else if (last.close > prev.close) {
      score += 15;
    }
    if (score >= 70) {
      return { side: 'BUY', score, reason: `Score ${score}/100 · ${tags.join(' · ')}` };
    }
  }

  if (ema9 < ema21 && isBearBar && rsi <= 58 && rsi >= 32) {
    let score = 50;
    const tags = ['EMA9<21', `RSI ${rsi.toFixed(0)}`, 'Bear close'];
    if (ema21 < ema50) {
      score += 25;
      tags.push('EMA21<50');
    }
    if (last.close < prev.low) {
      score += 20;
      tags.push('Break low');
    } else if (last.close < prev.close) {
      score += 15;
    }
    if (score >= 70) {
      return { side: 'SELL', score, reason: `Score ${score}/100 · ${tags.join(' · ')}` };
    }
  }

  return null;
}

export async function fetchDerivCandlesViaWs(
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
      if (results.length > 0) resolve(results);
      else reject(new Error('Deriv market WebSocket timed out.'));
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

export function getQueryParam(req: ApiReq, key: string, fallback = ''): string {
  const val = req.query?.[key];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0];
  return fallback;
}
