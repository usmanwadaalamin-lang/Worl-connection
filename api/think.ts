import type { IncomingMessage, ServerResponse } from 'http';
import {
  handleAnalyzeChart,
  handleSummarizeChat,
  handleThink,
  handleTranscribe,
  handleTranslate,
} from '../server/apiHandlers.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  let op = '';
  const rawUrl = String(req.url || '');
  try {
    op = new URL(rawUrl, 'http://localhost').searchParams.get('op') || '';
  } catch {
    op = '';
  }
  if (op === 'translate' || rawUrl.includes('/translate')) {
    await handleTranslate(req, res);
    return;
  }
  if (op === 'transcribe' || rawUrl.includes('/transcribe')) {
    await handleTranscribe(req, res);
    return;
  }
  if (op === 'summarize-chat' || rawUrl.includes('/summarize-chat')) {
    await handleSummarizeChat(req, res);
    return;
  }
  if (op === 'analyze-chart' || rawUrl.includes('/analyze-chart')) {
    await handleAnalyzeChart(req, res);
    return;
  }
  await handleThink(req, res);
}
