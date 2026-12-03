import { handleBills } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  return handleBills(req, res);
}
