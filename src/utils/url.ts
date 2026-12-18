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
