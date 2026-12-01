import { handleBuyData } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  return handleBuyData(req, res);
}
