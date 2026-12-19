import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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
} from './server/apiHandlers.ts';
import {
  handleAudioSpaces,
  handleGrowthHub,
  handleMarketPulse,
} from './server/growthHandlers.ts';
import {
  attachGroupMeetServer,
  handleGroupMeetHttp,
  handleGroupMeetStatus,
} from './server/groupMeetWs.ts';
import {
  handlePropFirmAdminIssue,
  handlePropFirmPurchase,
  handlePropFirmRouter,
  handlePropFirmTestEmail,
  handlePropFirmTiers,
} from './server/propfirmHandlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort) {
    return envPort;
  }
  const defaultPort = Number(process.env.DEFAULT_APP_PORT);
  if (Number.isFinite(defaultPort) && defaultPort > 0) return defaultPort;
  return 3000;
}

const PORT = resolvePort();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'usy-fx' });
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
    res.status(404).json({ error: `API endpoint not found (${req.method} ${req.path}).` });
  });

  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const candidates = [
      path.resolve(__dirname, 'dist', '.well-known', 'assetlinks.json'),
      path.resolve(__dirname, 'public', '.well-known', 'assetlinks.json'),
    ];
    for (const assetLinksPath of candidates) {
      if (fs.existsSync(assetLinksPath)) {
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.type('application/json; charset=utf-8').sendFile(assetLinksPath);
        return;
      }
    }
    res.status(404).json({ error: 'assetlinks.json not found.' });
  });

  const distPath = path.resolve(__dirname, 'dist');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' &&
      (Boolean(process.env.K_SERVICE) ||
        Boolean(process.env.RENDER) ||
        fs.existsSync(distPath)));

  if (!isProduction) {
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.type('application/javascript; charset=utf-8').send(
        `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
    try {
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        client.navigate(client.url);
      }
    } catch {}
  })());
});`,
      );
    });

    app.get(/\/assets\/.*\.(?:js|mjs|css|map)$/i, (_req, res) => {
      res.status(404).type('text/plain; charset=utf-8').send('Bundle asset not found in dev server.');
    });

    let viteMiddleware: express.RequestHandler | null = null;
    const viteReady = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        }),
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
        return vite;
      });
    viteReady.catch((err) => {
      console.error('Failed to initialize Vite middleware:', err);
    });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteReady;
        }
        if (viteMiddleware) {
          viteMiddleware(req, res, next);
          return;
        }
        next();
      } catch (err) {
        next(err);
      }
    });
  } else {
    if (fs.existsSync(distPath)) {
      app.get('/sw.js', (_req, res, next) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        next();
      });
      app.get('/manifest.json', (_req, res, next) => {
        res.setHeader('Cache-Control', 'no-cache');
        next();
      });
      app.use(express.static(distPath, { dotfiles: 'allow' }));
      app.get(/\/assets\/.*\.(?:js|mjs|css|map)$/i, (_req, res) => {
        res.status(404).type('text/plain; charset=utf-8').send('Bundle asset not found.');
      });
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`USY FX server listening on http://0.0.0.0:${PORT}`);
  });
  attachGroupMeetServer(httpServer);
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
