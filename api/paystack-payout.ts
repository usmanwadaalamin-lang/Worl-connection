import { handlePaystackPayout } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  return handlePaystackPayout(req, res);
}
