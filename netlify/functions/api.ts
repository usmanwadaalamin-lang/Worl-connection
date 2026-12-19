import express from 'express';
import serverless from 'serverless-http';
import {
  handleAnalyzeChart,
  handleBills,
  handleBuyData,
  handleDataPlans,
  handleDeveloperApi,
  handlePaystackPayout,
  handlePaystackSubaccount,
  handleProAi,
  handlePublicConfig,
  handleShortenLink,
  handleSummarizeChat,
  handleThink,
  handleTranscribe,
  handleTranslate,
  handleVerifyEmailDomain,
  handleVerifyPaystack,
  handleVerifyReceipt,
  handleYouTube,
} from '../../server/apiHandlers.ts';
import {
  handleAudioSpaces,
  handleGrowthHub,
  handleMarketPulse,
} from '../../server/growthHandlers.ts';
import {
  handleGroupMeetHttp,
  handleGroupMeetStatus,
} from '../../server/groupMeetWs.ts';
import {
  handlePropFirmAdminIssue,
  handlePropFirmPurchase,
  handlePropFirmRouter,
  handlePropFirmTestEmail,
  handlePropFirmTiers,
} from '../../server/propfirmHandlers.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Normalize Netlify Function paths (`/.netlify/functions/api/*` or `/*`) to `/api/*`
// so all shared handlers see the exact `/api/...` pathname they expect.
app.use((req, _res, next) => {
  const rawUrl = req.url || '/api';
  const qIdx = rawUrl.indexOf('?');
  const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
  const search = qIdx === -1 ? '' : rawUrl.slice(qIdx);

  let normPath = pathname;
  if (
    normPath === '/.netlify/functions/api' ||
    normPath.startsWith('/.netlify/functions/api/')
  ) {
    const stripped = normPath.slice('/.netlify/functions/api'.length);
    if (!stripped || stripped === '/') {
      normPath = '/api';
    } else if (stripped === '/api' || stripped.startsWith('/api/')) {
      normPath = stripped;
    } else {
      normPath = `/api${stripped.startsWith('/') ? '' : '/'}${stripped}`;
    }
  } else if (normPath !== '/api' && !normPath.startsWith('/api/')) {
    normPath =
      normPath === '/'
        ? '/api'
        : `/api${normPath.startsWith('/') ? '' : '/'}${normPath}`;
  }

  req.url = `${normPath}${search}`;
  next();
});

app.get('/api/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'usy-fx', runtime: 'netlify' });
});
app.get('/api/public-config', handlePublicConfig);

app.post('/api/verify-email-domain', handleVerifyEmailDomain);
app.post('/api/think', (req, res) => {
  const op = typeof req.query?.op === 'string' ? req.query.op : '';
  if (op === 'translate') return handleTranslate(req, res);
  if (op === 'transcribe') return handleTranscribe(req, res);
  if (op === 'summarize-chat') return handleSummarizeChat(req, res);
  if (op === 'analyze-chart') return handleAnalyzeChart(req, res);
  return handleThink(req, res);
});
app.post('/api/analyze-chart', handleAnalyzeChart);
app.post('/api/verify-receipt', handleVerifyReceipt);
app.all('/api/verify-paystack', handleVerifyPaystack);
app.get('/api/paystack-subaccount', handlePaystackSubaccount);
app.post('/api/paystack-subaccount', handlePaystackSubaccount);
app.post('/api/paystack-payout', handlePaystackPayout);
app.all('/api/data-plans', handleDataPlans);
app.all('/api/buy-data', (req, res) => {
  if ((req.method || 'GET').toUpperCase() === 'GET') {
    return handleDataPlans(req, res);
  }
  return handleBuyData(req, res);
});
app.post('/api/translate', handleTranslate);
app.post('/api/transcribe', handleTranscribe);
app.post('/api/summarize-chat', handleSummarizeChat);
app.post('/api/shorten-link', handleShortenLink);
app.get('/api/youtube', handleYouTube);
app.all('/api/bills', handleBills);
app.all('/api/pro-ai', handleProAi);
app.all('/api/market-pulse', handleMarketPulse);
app.all('/api/growth', handleGrowthHub);
app.all('/api/growth/*', handleGrowthHub);
app.all('/api/spaces', handleAudioSpaces);
app.all('/api/spaces/*', handleAudioSpaces);
app.get('/api/group-meet/status', handleGroupMeetStatus);
app.all('/api/group-meet/action', handleGroupMeetHttp);
app.all('/api/group-meet/poll', handleGroupMeetHttp);
app.get('/api/propfirm/tiers', handlePropFirmTiers);
app.post('/api/propfirm/provision', handlePropFirmPurchase);
app.post('/api/propfirm/admin-issue', handlePropFirmAdminIssue);
app.post('/api/propfirm/test-email', handlePropFirmTestEmail);
app.all('/api/propfirm/*', handlePropFirmRouter);
app.all('/api/v1', handleDeveloperApi);
app.all('/api/v1/*', handleDeveloperApi);

app.all('/api/*', (req, res) => {
  res
    .status(404)
    .json({ error: `API endpoint not found (${req.method} ${req.path}).` });
});

app.all('/api', (_req, res) => {
  res.status(200).json({ ok: true, service: 'usy-fx', runtime: 'netlify' });
});

export const handler = serverless(app);
