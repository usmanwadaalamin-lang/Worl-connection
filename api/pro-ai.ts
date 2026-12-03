import { handleProAi } from '../server/apiHandlers.ts';

export default async function handler(req: any, res: any) {
  return handleProAi(req, res);
}
