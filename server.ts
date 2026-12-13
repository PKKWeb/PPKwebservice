import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

import fs from 'fs';

// Helper to resolve a valid Gemini API key from environment or local env files
const resolveApiKey = (): string | null => {
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey && !envKey.startsWith('__AISTUDIO_SECRET_')) {
    return envKey;
  }

  const candidateFiles = ['.env', '.env.local', '.env.example'];
  for (const fileName of candidateFiles) {
    try {
      const filePath = path.resolve(__dirname, fileName);
      if (fs.existsSync(filePath)) {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const match = fileContent.match(/GEMINI_API_KEY=["']?([^"'\r\n]+)["']?/);
        if (match && match[1]) {
          const val = match[1].trim();
          if (val && !val.startsWith('__AISTUDIO_SECRET_')) {
            process.env.GEMINI_API_KEY = val;
            return val;
          }
        }
      }
    } catch {
      // Ignore read errors
    }
  }

  return envKey && !envKey.startsWith('__AISTUDIO_SECRET_') ? envKey : null;
};

// Server-side Gemini AI client instance
const getAiClient = () => {
  const apiKey = resolveApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

// Status endpoint for checking AI readiness
app.get('/api/ai/status', (_req, res) => {
  const apiKey = resolveApiKey();
  const hasKey = Boolean(apiKey && !apiKey.startsWith('__AISTUDIO_SECRET_'));
  res.json({
    ok: true,
    hasApiKey: hasKey,
    model: 'gemini-4-hydrogen',
  });
});

// Assistant chat generation endpoint
app.post('/api/assistant/chat', async (req, res) => {
  try {
    const { prompt, conversationHistory, userContext, mode } = req.body;

    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_MISSING',
        message: 'Змінна середовища GEMINI_API_KEY не знайдена. Перевірте Settings > Secrets або налаштування оточення.',
      });
    }

    const roleName = userContext?.role || 'Власник';
    const userName = userContext?.name || 'Даніїл';
    const outlet = userContext?.outlet || 'Одеса · Усі точки';

    // Map mode to ThinkingLevel if provided
    let thinkingConfig: { thinkingLevel?: ThinkingLevel } | undefined = undefined;
    if (mode === 'fast') {
      thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else if (mode === 'smart') {
      thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
    }

    const historyFormatted = Array.isArray(conversationHistory)
      ? conversationHistory
          .slice(-6)
          .map((m: { role: string; text: string }) => `${m.role === 'user' ? 'Користувач' : 'Асистент'}: ${m.text}`)
          .join('\n')
      : '';

    const systemInstruction = `Ти — інтелектуальний бізнес-асистент та аналітик CRM-системи мережі розливного пива «Пивна Кают Компанія» (Одеса, Україна).
Поточний користувач: ${userName} (${roleName}), локація: ${outlet}.
Компанія оперує трьома роздрібними точками (Точка «Центр», Точка «Привоз», Точка «Таїрова») та Центральним складом (Холодна зона А).
Категорії товарів: розливне пиво (світле, темне, нефільтроване, крафт, сидр, квас) у ПЕТ-пляшках (1л, 1.5л, 2л) та кегах (30л, 50л), снеки (вобла, сухарики, арахіс, кальмари).
Відповідай виключно українською мовою. Будь конкретним, діловим, доброзичливим та орієнтованим на користь для бізнесу.
Якщо доречно навести порівняльні дані, залишки або фінансові розрахунки — обов'язково заповни об'єкт "table" з headers та rows (рядки масиву стрічок).
Якщо є дієва порада або наступний практичний крок — вкажи "note".
Якщо користувач запитує текст для клієнта (наприклад, SMS/Telegram-повідомлення) — вкажи "clientQuote".`;

    const contents = `${historyFormatted ? `Історія діалогу:\n${historyFormatted}\n\n` : ''}Запит від ${roleName} ${userName}: ${prompt}`;

    const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let lastError: any = null;
    let response: any = null;
    let usedModel = modelsToTry[0];

    for (const modelCandidate of modelsToTry) {
      try {
        response = await ai.models.generateContent({
          model: modelCandidate,
          contents,
          config: {
            systemInstruction,
            thinkingConfig,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                text: {
                  type: Type.STRING,
                  description: 'Основна відповідь на запит користувача українською мовою',
                },
                table: {
                  type: Type.OBJECT,
                  properties: {
                    headers: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Заголовки колонок таблиці',
                    },
                    rows: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      description: 'Рядки таблиці з даними',
                    },
                  },
                },
                note: {
                  type: Type.STRING,
                  description: 'Коротка порада або висновок',
                },
                clientQuote: {
                  type: Type.STRING,
                  description: 'Готовий текст для клієнта, якщо доречно',
                },
              },
              required: ['text'],
            },
          },
        });
        usedModel = modelCandidate;
        break;
      } catch (err: any) {
        lastError = err;
        console.warn(`Model ${modelCandidate} failed, trying next fallback:`, err?.message || err);
      }
    }

    if (!response) {
      throw lastError || new Error('No model available');
    }

    const rawText = (response.text ?? '').trim();
    let parsed: any = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { text: rawText || 'Відповідь сформована.' };
    }

    return res.json({
      ok: true,
      data: {
        id: `am-${Date.now()}`,
        role: 'assistant',
        text: parsed.text || 'Відповідь отримана.',
        table: parsed.table?.headers && parsed.table?.rows ? parsed.table : undefined,
        note: parsed.note || undefined,
        clientQuote: parsed.clientQuote || undefined,
        model: usedModel,
      },
    });
  } catch (error: any) {
    console.error('Gemini API assistant error:', error?.message || error);
    let status = error?.status || 500;
    let rawMessage = error?.message || '';
    let parsedMessage = rawMessage;

    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed?.error?.message) {
        parsedMessage = parsed.error.message;
      }
      if (parsed?.error?.code && typeof parsed.error.code === 'number') {
        status = parsed.error.code;
      }
    } catch {
      // Not JSON string
    }

    let userFriendly = 'Помилка виклику моделі Gemini AI';
    if (status === 401 || parsedMessage.includes('API key not valid')) {
      userFriendly = 'Недійсний або непідтримуваний API-ключ Gemini. Перевірте налаштування GEMINI_API_KEY.';
    } else if (status === 429) {
      userFriendly = 'Перевищено ліміт запитів Gemini AI. Будь ласка, зачекайте хвилину.';
    } else if (status === 503) {
      userFriendly = 'Сервери Gemini тимчасово перевантажені. Спробуйте ще раз через мить.';
    } else if (parsedMessage) {
      userFriendly = `ШІ: ${parsedMessage}`;
    }

    return res.status(status).json({
      error: 'GEMINI_API_ERROR',
      message: userFriendly,
    });
  }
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

app.listen(port, '0.0.0.0', () => {
  console.log(`Server listening on port ${port}`);
});
