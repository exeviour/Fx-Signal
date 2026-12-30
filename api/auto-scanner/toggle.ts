import type { ApiReq, ApiRes } from '../_lib.ts';

export default function handler(req: ApiReq, res: ApiRes) {
  const body = (req.body ?? {}) as { enabled?: unknown };
  res.status(200).json({
    enabled: Boolean(body.enabled),
    intervalSeconds: 30,
    alertsSentCount: 0,
  });
}
