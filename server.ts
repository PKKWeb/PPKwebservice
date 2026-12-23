import http from 'node:http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import apiApp from './api/index.ts';
import { attachTeamChatWebSocket, sharedTeamChatService } from './api/teamChat.ts';
import { attachTelegramWebSocket, sharedTelegramMtprotoService } from './api/telegramMtproto.ts';
import {
  readSessionFromRequest,
  safeErrorMiddleware,
  securityHeadersMiddleware,
} from './security/index.ts';
import { buildLoginRedirectUrl } from './src/docslib/utils/safeReturnUrl.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeadersMiddleware);

// Mount API application (handles /api/auth/*, /api/docs/*, /api/team-chat/*, /api/ai/status, /api/assistant/chat, etc.)
app.use(apiApp);

// Fail-closed server-side auth guard for direct HTML navigation to /docslib and /docslib/*
app.get(['/docslib', '/docslib/*'], (req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  const accept = typeof req.headers.accept === 'string' ? req.headers.accept : '';
  const isAssetLike =
    /\.[a-zA-Z0-9]{1,8}$/.test(req.path) && !req.path.endsWith('.html');
  const isHtmlRequest = !isAssetLike && (accept.includes('text/html') || accept === '*/*' || !accept);

  if (isHtmlRequest) {
    const session = readSessionFromRequest(req);
    if (!session) {
      res.redirect(302, buildLoginRedirectUrl(req.originalUrl || '/docslib'));
      return;
    }
  }
  next();
});

// Mount Vite middleware in development, or serve dist static in production
if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.resolve(__dirname, 'dist')));
  app.get('*', (_req, res) => {
    res.sendFile(path.resolve(__dirname, 'dist/index.html'));
  });
}

app.use(safeErrorMiddleware);

const httpServer = http.createServer(app);
attachTeamChatWebSocket(httpServer, sharedTeamChatService);
attachTelegramWebSocket(httpServer, sharedTelegramMtprotoService);

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`Server listening on port ${port}`);
});

if (process.env.PPK_OCR_WORKER === '1') {
  const tick = async () => {
    let waitMs = 5000;
    try {
      if (await apiApp.locals.processVaultJob()) waitMs = 500;
    } catch {
      console.warn('[vault] Черга OCR недоступна. Наступна спроба за 30 с.');
      waitMs = 30000;
    }
    if (httpServer.listening) setTimeout(tick, waitMs).unref();
  };
  httpServer.once('listening', () => { void tick(); });
}
