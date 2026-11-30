import { handlePaystackSubaccount } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  return handlePaystackSubaccount(req, res);
}
