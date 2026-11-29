import { handleVerifyPaystack } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  return handleVerifyPaystack(req, res);
}
