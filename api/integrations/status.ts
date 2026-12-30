import { getIntegrationsStatus, type ApiReq, type ApiRes } from '../_lib.ts';

export default function handler(_req: ApiReq, res: ApiRes) {
  res.status(200).json(getIntegrationsStatus());
}
