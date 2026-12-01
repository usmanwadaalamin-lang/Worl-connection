import { handleBuyData, handleDataPlans } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  const method = String(req?.method || 'GET').toUpperCase();
  const url = String(req?.url || '');
  if (method === 'GET' || url.includes('data-plans')) {
    return handleDataPlans(req, res);
  }
  return handleBuyData(req, res);
}
