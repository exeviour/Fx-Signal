import { FETCH_TIMEOUT_MS, type ApiReq, type ApiRes } from '../_lib.ts';

export default async function handler(_req: ApiReq, res: ApiRes) {
  const token = process.env.DERIV_API_TOKEN?.trim();
  const appId = process.env.DERIV_APP_ID?.trim();

  if (!token || !appId) {
    res.status(503).json({
      configured: false,
      error:
        'Configure DERIV_API_TOKEN and DERIV_APP_ID in AI Studio Settings -> Secrets or Vercel Project Settings -> Environment Variables.',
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

    res.status(200).json({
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
}
