import { handleDataPlans } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  return handleDataPlans(req, res);
}
