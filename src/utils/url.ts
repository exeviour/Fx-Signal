export function sanitizeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeTelHref(raw: string): string | null {
  const cleaned = raw.trim().replace(/^tel:/i, '').trim();
  if (!cleaned) return null;
  if (!/^[+\d\s().-]{3,24}$/.test(cleaned)) {
    return null;
  }
  const dialable = cleaned.replace(/[\s().-]/g, '');
  return dialable.length >= 3 ? `tel:${dialable}` : null;
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Just now';
  const timeMs = Date.parse(iso);
  if (Number.isNaN(timeMs)) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - timeMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timeMs).toLocaleDateString();
}

export function computeRiskReward(
  entryVal: string | number,
  slVal: string | number,
  tpVal: string | number,
): string | null {
  const entry = Number(entryVal);
  const sl = Number(slVal);
  const tp = Number(tpVal);
  if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp)) {
    return null;
  }
  const risk = Math.abs(entry - sl);
  const reward = Math.abs(tp - entry);
  if (risk <= 0 || reward <= 0) return null;
  const ratio = reward / risk;
  return `1:${ratio.toFixed(2)}`;
}

export function formatMt5Timeframe(tf?: string): string {
  if (!tf) return '';
  const cleaned = tf.trim().toLowerCase();
  const map: Record<string, string> = {
    '1m': 'M1',
    '5m': 'M5',
    '15m': 'M15',
    '30m': 'M30',
    '1h': 'H1',
    '4h': 'H4',
    '1d': 'D1',
  };
  return map[cleaned] ?? tf.trim().toUpperCase();
}

export function formatTelegramTime(iso?: string): string {
  if (!iso) return '';
  const timeMs = Date.parse(iso);
  if (Number.isNaN(timeMs)) return '';
  const d = new Date(timeMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatSideTitle(side: string): string {
  const upper = side.toUpperCase();
  if (upper.includes('SELL') || upper.includes('PUT')) return 'Sell';
  if (upper.includes('BUY') || upper.includes('CALL')) return 'Buy';
  return side;
}

export function resolveSignalTargets(signal: {
  entry: string | number;
  tp: string | number;
  tp1?: string | number;
  tp2?: string | number;
}): { tp1: string; tp2: string } {
  if (signal.tp1 !== undefined && signal.tp2 !== undefined) {
    return { tp1: String(signal.tp1), tp2: String(signal.tp2) };
  }
  const entryNum = Number(signal.entry);
  const tpNum = Number(signal.tp);
  if (Number.isFinite(entryNum) && Number.isFinite(tpNum)) {
    const tpStr = String(signal.tp);
    const decMatch = tpStr.match(/\.(\d+)/);
    const decimals = decMatch ? decMatch[1].length : 2;
    const mid = (entryNum + tpNum) / 2;
    return {
      tp1: signal.tp1 !== undefined ? String(signal.tp1) : mid.toFixed(decimals),
      tp2: signal.tp2 !== undefined ? String(signal.tp2) : String(signal.tp),
    };
  }
  return {
    tp1: signal.tp1 !== undefined ? String(signal.tp1) : String(signal.tp),
    tp2: signal.tp2 !== undefined ? String(signal.tp2) : String(signal.tp),
  };
}

export function formatSignalCardText(signal: {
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
  const upperStatus = String(signal.status ?? '').toUpperCase();
  const isTp1 = upperStatus.includes('TP 1') || upperStatus.includes('TP1');
  const isTp2 = upperStatus.includes('TP 2') || upperStatus.includes('TP2');
  const isTpHit = isTp1 || isTp2 || upperStatus.includes('TP HIT');
  const isSlHit = upperStatus.includes('SL HIT') || upperStatus === 'SL';
  const isInProfit = upperStatus.includes('IN PROFIT');

  const targets = resolveSignalTargets(signal);
  const tf = formatMt5Timeframe(signal.timeframe);
  const sideTitle = formatSideTitle(signal.side);

  if (isInProfit) {
    return `${signal.symbol} in Profits 🔥🔥`;
  }

  if (isTpHit) {
    const levelLabel = signal.hitLevel || (isTp1 ? 'TP 1' : isTp2 ? 'TP 2' : 'TP 1');
    const hitPrice = signal.hitPrice ?? (isTp1 ? targets.tp1 : targets.tp2);
    return ['🎯 Successful Signal', `📊 ${signal.symbol}`, `${levelLabel} Hit @ ${hitPrice}`].join('\n');
  }

  if (isSlHit) {
    const hitPrice = signal.hitPrice ?? signal.sl;
    return ['❌ SL Triggered', `📊 ${signal.symbol}`, `SL Hit @ ${hitPrice}`].join('\n');
  }

  const upperSide = String(signal.side ?? '').toUpperCase();
  const sideEmoji = upperSide.includes('SELL') || upperSide.includes('PUT') ? '📈' : '📉';

  const lines = ['🔔SIGNALPULSE', '', `🔮${signal.symbol}`];
  if (tf) lines.push(`🕛${tf}`);
  lines.push(`${sideEmoji}${sideTitle}`);
  lines.push('');
  lines.push(`🧪TP 1: ${targets.tp1}`);
  lines.push(`🧪TP 2: ${targets.tp2}`);
  lines.push(`🦠SL: ${signal.sl}`);
  return lines.join('\n');
}

export async function readJsonSafe<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    if (response.status === 404 || text.includes('The page could not be found')) {
      throw new Error(
        'Backend API endpoint not found (404). Push the latest GitHub commit with vercel.json and /api/* functions, or use your AI Studio Publish URL.',
      );
    }
    throw new Error(`Server returned HTTP ${response.status} with non-JSON response.`);
  }
}
