import http from 'node:http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import apiApp from './api/index.ts';
import { attachTeamChatWebSocket, sharedTeamChatService } from './api/teamChat.ts';
import { attachTelegramWebSocket, sharedTelegramMtprotoService } from './api/telegramMtproto.ts';
import { safeErrorMiddleware, securityHeadersMiddleware } from './security/index.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeadersMiddleware);

// Mount API application (handles /api/auth/*, /api/team-chat/*, /api/ai/status, /api/assistant/chat, etc.)
app.use(apiApp);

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
