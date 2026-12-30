import { formatSignalAlertHtml, sendTelegramHtml, type ApiReq, type ApiRes } from '../_lib.ts';

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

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
    res.status(200).json({
      ok: true,
      sentCount: blocks.length,
      messageId: result.messageId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send Telegram broadcast.';
    const statusCode = message.includes('Environment Variables') ? 503 : 502;
    res.status(statusCode).json({ error: message });
  }
}
