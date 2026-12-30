import { formatSignalAlertHtml, sendTelegramHtml, type ApiReq, type ApiRes } from '../_lib.ts';

const recentAutoDispatches = new Map<string, number>();

function isDuplicateAutoDispatch(keys: string[], ttlMs: number): boolean {
  const now = Date.now();
  for (const [k, expiresAt] of recentAutoDispatches.entries()) {
    if (expiresAt <= now) {
      recentAutoDispatches.delete(k);
    }
  }
  if (keys.some((k) => (recentAutoDispatches.get(k) ?? 0) > now)) {
    return true;
  }
  for (const k of keys) {
    recentAutoDispatches.set(k, now + ttlMs);
  }
  return false;
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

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
    const upperStatus = status.toUpperCase();
    const dedupKeys = [`auto:${symbol}:${timeframe}:${side}:${upperStatus}`];
    if (signalId) {
      dedupKeys.push(`id:${signalId}:${upperStatus}`);
    }
    const ttlMs = upperStatus === 'OPEN' ? 30 * 60_000 : 15 * 60_000;
    if (isDuplicateAutoDispatch(dedupKeys, ttlMs)) {
      res.status(200).json({ ok: true, deduplicated: true });
      return;
    }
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
    res.status(200).json({ ok: true, messageId: result.messageId });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send Telegram alert.';
    const statusCode = message.includes('Environment Variables') ? 503 : 502;
    res.status(statusCode).json({ error: message });
  }
}
