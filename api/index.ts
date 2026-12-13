import express from 'express';
import { installSecurity } from '../security/index.ts';
import { jsonBody } from '../security/input.ts';
import { assistantRequest, assistantReply, assistantRules, assistantFailure } from '../security/assistant.ts';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
installSecurity(app);

// Helper to resolve a valid Gemini API key from environment or local env files
export const resolveApiKey = (): string | null => {
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey && !envKey.startsWith('__AISTUDIO_SECRET_')) {
    return envKey;
  }

  const rootDir = path.resolve(__dirname, '..');
  const candidateFiles = [
    path.join(rootDir, '.env'),
    path.join(rootDir, '.env.local'),
    path.join(rootDir, '.env.example'),
    path.join(__dirname, '.env'),
    path.join(__dirname, '.env.local'),
    path.join(__dirname, '.env.example'),
  ];

  for (const filePath of candidateFiles) {
    try {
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
export const getAiClient = () => {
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

// Status handler
export const statusHandler = (_req: express.Request, res: express.Response) => {
  const apiKey = resolveApiKey();
  const hasKey = Boolean(apiKey && !apiKey.startsWith('__AISTUDIO_SECRET_'));
  res.json({
    ok: true,
    hasApiKey: hasKey,
    model: 'gemini-4-hydrogen',
  });
};

// Chat handler
export const chatHandler = async (req: express.Request, res: express.Response) => {
  try {
    const request = assistantRequest(req.body, res.locals.trustedContext);
    if (!request) return res.status(400).json({ error: 'INVALID_INPUT' });
    const { mode, contents } = request;

    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY_MISSING',
        message: 'Змінна середовища GEMINI_API_KEY не знайдена. Перевірте Settings > Environment Variables на Vercel або налаштування оточення.',
      });
    }

    // Map mode to ThinkingLevel if provided
    let thinkingConfig: { thinkingLevel?: ThinkingLevel } | undefined = undefined;
    if (mode === 'fast') {
      thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else if (mode === 'smart') {
      thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
    }

    const systemInstruction = `Ти — інтелектуальний бізнес-асистент та аналітик CRM-системи мережі розливного пива «Пивна Кают Компанія» (Одеса, Україна).
${assistantRules}
Компанія оперує трьома роздрібними точками (Точка «Центр», Точка «Привоз», Точка «Таїрова») та Центральним складом (Холодна зона А).
Категорії товарів: розливне пиво (світле, темне, нефільтроване, крафт, сидр, квас) у ПЕТ-пляшках (1л, 1.5л, 2л) та кегах (30л, 50л), снеки (вобла, сухарики, арахіс, кальмари).
Відповідай виключно українською мовою. Будь конкретним, діловим, доброзичливим та орієнтованим на користь для бізнесу.
Якщо доречно навести порівняльні дані, залишки або фінансові розрахунки — обов'язково заповни об'єкт "table" з headers та rows (рядки масиву стрічок).
Якщо є дієва порада або наступний практичний крок — вкажи "note".
Якщо користувач запитує текст для клієнта (наприклад, SMS/Telegram-повідомлення) — вкажи "clientQuote".`;

    const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let lastError: unknown;
    let response: { text?: string } | undefined;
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
      } catch (err) {
        lastError = err;
        console.warn(`Model ${modelCandidate} failed`);
      }
    }

    if (!response) throw lastError;
    const answer = assistantReply(response.text);
    if (!answer) throw new Error('Invalid assistant response');
    return res.json({
      ok: true,
      data: { ...answer, id: `am-${Date.now()}`, role: 'assistant', model: usedModel },
    });
  } catch (error) {
    const { status, message } = assistantFailure(error);
    return res.status(status).json({ error: 'GEMINI_API_ERROR', message });
  }
};

// Support both prefixed /api routes and root routes (for Vercel rewrites compatibility)
app.get('/api/ai/status', statusHandler);
app.get('/ai/status', statusHandler);
app.post(['/api/assistant/chat', '/assistant/chat'], jsonBody(512 * 1024), chatHandler);

export default app;
