import { sendTelegramHtml, type ApiReq, type ApiRes } from '../_lib.ts';

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  try {
    const result = await sendTelegramHtml(
      [
        '<b>SignalPulse Test Alert</b>',
        'Telegram bot delivery from SignalPulse is active and ready for live signals &amp; TP 1 / TP 2 / SL hit alerts.',
      ].join('\n'),
    );
    res.status(200).json({ ok: true, messageId: result.messageId });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to send test Telegram alert.';
    const statusCode = message.includes('Environment Variables') ? 503 : 502;
    res.status(statusCode).json({ error: message });
  }
}
