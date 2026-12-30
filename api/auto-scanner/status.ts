import { getIntegrationsStatus, type ApiReq, type ApiRes } from '../_lib.ts';

export default function handler(_req: ApiReq, res: ApiRes) {
  const status = getIntegrationsStatus();
  res.status(200).json({
    enabled: true,
    intervalSeconds: 30,
    granularity: 300,
    lastScanAt: null,
    alertsSentCount: 0,
    tpHitsCount: 0,
    slHitsCount: 0,
    lastDispatchError: null,
    derivConfigured: status.derivConfigured,
    telegramConfigured: status.telegramConfigured,
    serverManaged: false,
  });
}
