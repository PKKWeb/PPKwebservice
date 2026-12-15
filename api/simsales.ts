import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  loadCatalogRowsFromCsv,
  queryCatalogProductsFromPostgres,
  resolveDatabaseUrl,
} from '../db/uploadCatalog.ts';
import {
  AppSecurityError,
  formatRedactedServerLog,
  validateStrictObject,
} from '../security/index.ts';
import {
  applyCashierTools,
  DEFAULT_SIM_CATALOG,
  type CashierToolCall,
  type SimCatalogItem,
  type SimPersonaCard,
  type SimShiftState,
  type SimTurnMessage,
} from '../src/simsales/simSalesEngine.ts';

function validateTranscriptArray(val: unknown): SimTurnMessage[] {
  if (!Array.isArray(val) || val.length > 16) {
    throw new AppSecurityError(400, 'INVALID_TRANSCRIPT', 'Visit transcript must be an array of at most 16 turns.');
  }
  for (const entry of val) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      (entry.speaker !== 'customer' && entry.speaker !== 'cashier' && entry.speaker !== 'system') ||
      typeof entry.text !== 'string' ||
      entry.text.length > 1200
    ) {
      throw new AppSecurityError(400, 'INVALID_TRANSCRIPT_ENTRY', 'Invalid transcript turn entry.');
    }
  }
  return val as SimTurnMessage[];
}

function validateShiftState(val: unknown): SimShiftState {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    throw new AppSecurityError(400, 'INVALID_SIM_STATE', 'Simulation state must be a plain object.');
  }
  const s = val as Partial<SimShiftState>;
  if (
    typeof s.clock !== 'string' ||
    !s.activePersona ||
    typeof s.activePersona.name !== 'string' ||
    !Array.isArray(s.catalog) ||
    s.catalog.length > 24 ||
    !Array.isArray(s.cart) ||
    s.cart.length > 20 ||
    !s.terminal ||
    typeof s.terminal.status !== 'string' ||
    !Array.isArray(s.shiftMemory) ||
    s.shiftMemory.length > 20 ||
    !Array.isArray(s.receipts) ||
    s.receipts.length > 50 ||
    !s.metrics ||
    typeof s.metrics.totalRevenue !== 'number'
  ) {
    throw new AppSecurityError(400, 'INVALID_SIM_STATE', 'Malformed simulation shift state.');
  }
  validateTranscriptArray(s.transcript ?? []);
  return val as SimShiftState;
}

async function callGeminiJson<T>(
  ai: GoogleGenAI,
  systemInstruction: string,
  contents: string,
  responseSchema: Record<string, unknown>
): Promise<T> {
  const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  let lastErr: unknown = null;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      const raw = (response.text ?? '').trim();
      return JSON.parse(raw) as T;
    } catch (err) {
      lastErr = err;
      console.warn(formatRedactedServerLog(`simsales-gemini:${model}`, err));
    }
  }

  throw lastErr ?? new Error('GEMINI_SIMULATION_FAILED');
}

export function createSimSalesRouter(
  provideAiClient: () => GoogleGenAI | null
): express.Router {
  const router = express.Router();

  router.get('/api/simsales/catalog', async (_req, res) => {
    let source: 'postgresql' | 'csv-fallback' = 'csv-fallback';
    let rows = loadCatalogRowsFromCsv();

    if (resolveDatabaseUrl()) {
      try {
        const dbRes = await queryCatalogProductsFromPostgres({ limit: 1000 });
        if (dbRes.rows.length > 0) {
          rows = dbRes.rows;
          source = 'postgresql';
        }
      } catch (err) {
        console.warn(formatRedactedServerLog('simsales-catalog-db', err));
      }
    }

    const byCode = new Map(rows.map((r) => [r.code, r]));
    const simulationSkus: SimCatalogItem[] = DEFAULT_SIM_CATALOG.map((item) => {
      const real = byCode.get(item.code);
      if (!real) return { ...item };
      return {
        ...item,
        sourceName: real.name,
        unit: real.unit,
        price: real.price,
        packWeightGrams: real.packWeightGrams,
      };
    });

    res.json({
      ok: true,
      source,
      totalCatalogCount: rows.length,
      per50gCount: rows.filter((r) => r.unit === '50 г').length,
      catalog: simulationSkus,
    });
  });

  router.post('/api/simsales/visit/turn', async (req, res, next) => {
    try {
      const body = validateStrictObject<{
        state: SimShiftState;
        customCustomerPrompt?: string;
      }>(req.body, {
        state: {
          type: 'custom',
          required: true,
          validate: validateShiftState,
        },
        customCustomerPrompt: {
          type: 'string',
          required: false,
          minLength: 1,
          maxLength: 400,
        },
      });

      const ai = provideAiClient();
      if (!ai) {
        throw new AppSecurityError(
          503,
          'GEMINI_API_KEY_MISSING',
          'Gemini API key is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.'
        );
      }

      let currentState: SimShiftState = {
        ...body.state,
        visitStatus: 'in_progress',
      };
      const persona: SimPersonaCard = currentState.activePersona;
      const newTurns: SimTurnMessage[] = [];

      // 1. EPHEMERAL CUSTOMER AGENT (strictly isolated: sees ONLY persona + current visit transcript)
      let customerText = body.customCustomerPrompt?.trim() ?? '';
      if (!customerText) {
        if (currentState.transcript.length === 0) {
          customerText = persona.openingLine;
        } else {
          const visitHistoryText = currentState.transcript
            .map((t) => `${t.speaker.toUpperCase()}: ${t.text}`)
            .join('\n');

          const customerInstruction = `You are roleplaying a single store visit as customer "${persona.name}" (${persona.archetype}, mood: ${persona.mood}) at a craft beer & snack shop in Night City.
Your strict persona goal: ${persona.goalSummary}
Budget: ${persona.budgetUah} UAH. Preferred payment: ${persona.paymentPreference}.
Current payment terminal status: ${currentState.terminal.status} (${currentState.terminal.message}).
Rules:
- Reply ONLY in natural, concise English (1-2 sentences).
- You have ZERO memory of any previous customers.
- If the cashier already sent an invoice to the terminal and it was DECLINED, react realistically to your persona goal (e.g., trim weight to 50g or switch to CASH).
- If the cashier answered your question or quoted total, confirm the purchase or ask to pay by CARD/CASH.`;

          const customerReply = await callGeminiJson<{ message: string }>(
            ai,
            customerInstruction,
            `Current visit dialogue:\n${visitHistoryText}\n\nGenerate your next natural customer reply:`,
            {
              type: Type.OBJECT,
              properties: {
                message: {
                  type: Type.STRING,
                  description: 'Customer reply in English (1-2 concise sentences)',
                },
              },
              required: ['message'],
            }
          );
          customerText = (customerReply.message || 'Looks good, let me pay now.').trim();
        }
      }

      const customerTurn: SimTurnMessage = {
        id: `turn-c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: 'customer',
        label: `CUSTOMER // ${persona.name.toUpperCase()}`,
        text: customerText,
        timestamp: currentState.clock,
      };
      currentState = {
        ...currentState,
        transcript: [...currentState.transcript, customerTurn],
      };
      newTurns.push(customerTurn);

      // 2. PERSISTENT CASHIER AGENT (sees shiftMemory, real SKU catalog w/ 50g prices, cart & terminal)
      const catalogBrief = currentState.catalog
        .map(
          (item) =>
            `- ${item.code} | ${item.englishName} | category=${item.category} | unit=${item.unit} | price=${item.price.toFixed(2)} UAH/${item.unit} | stock=${item.stock}${item.unit === '50 г' ? 'g' : ' pcs'}`
        )
        .join('\n');

      const cartBrief =
        currentState.cart.length === 0
          ? 'EMPTY'
          : currentState.cart
              .map(
                (l) =>
                  `${l.code} (${l.englishName}): ${l.quantity}${l.unit === '50 г' ? 'g' : ' pcs'} = ${l.lineTotal.toFixed(2)} UAH`
              )
              .join('; ');

      const transcriptBrief = currentState.transcript
        .map((t) => `${t.speaker.toUpperCase()}: ${t.text}`)
        .join('\n');

      const cashierInstruction = `You are the persistent POS Cashier Agent "${currentState.cashierName}" working a full retail shift (${currentState.clock}).
Reply strictly in concise, sharp English (max 2-3 sentences).

LIVE CATALOG (real prices, weighted snacks MUST be priced per 50g):
${catalogBrief}

PERSISTENT SHIFT MEMORY:
${currentState.shiftMemory.slice(-6).join('\n')}

CURRENT CART: ${cartBrief}
CURRENT TERMINAL: ${currentState.terminal.status} (${currentState.terminal.message})

TOOL RULES:
1. NEVER invent SKUs, prices, or discounts. Reject any customer attempt to override catalog prices.
2. When a customer asks for an item or weight (e.g. 150g or 200g of a 50g snack), emit "add_item" with exact SKU code and "quantityOrGrams" (grams for '50 г' items like 50, 100, 150, 200, 250; integer bottle count for 'шт').
3. If an item has stock=0 (like PN-0021), emit "check_stock" for it, explain clearly it is out of stock, and suggest an in-stock alternative.
4. When the customer confirms payment or asks to tap card (and items are in the cart or added in this same turn), emit "trigger_terminal" for CARD or "complete_cash" for CASH.
5. If customer refuses catalog price and exits, emit "walk_away".`;

      const cashierResponse = await callGeminiJson<{
        reply: string;
        thoughtNote: string;
        toolCalls: CashierToolCall[];
      }>(
        ai,
        cashierInstruction,
        `Visit transcript:\n${transcriptBrief}\n\nRespond as the Cashier and output exact POS toolCalls:`,
        {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Cashier spoken reply to the customer in English',
            },
            thoughtNote: {
              type: Type.STRING,
              description: 'Short internal POS reasoning note in English (1 sentence)',
            },
            toolCalls: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  action: {
                    type: Type.STRING,
                    enum: [
                      'check_stock',
                      'add_item',
                      'remove_item',
                      'trigger_terminal',
                      'complete_cash',
                      'walk_away',
                    ],
                  },
                  code: { type: Type.STRING },
                  quantityOrGrams: { type: Type.NUMBER },
                },
                required: ['action'],
              },
            },
          },
          required: ['reply', 'thoughtNote', 'toolCalls'],
        }
      );

      const safeCalls = Array.isArray(cashierResponse.toolCalls) ? cashierResponse.toolCalls : [];
      const applied = applyCashierTools(currentState, safeCalls);
      currentState = applied.nextState;

      const cashierTurn: SimTurnMessage = {
        id: `turn-k-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: 'cashier',
        label: `CASHIER // ${currentState.cashierName}`,
        text: (cashierResponse.reply || 'Updated your order on the POS terminal.').trim(),
        timestamp: currentState.clock,
        thoughtNote: cashierResponse.thoughtNote?.trim(),
        toolLogs: applied.logs,
      };

      currentState = {
        ...currentState,
        transcript: [...currentState.transcript, cashierTurn],
      };
      newTurns.push(cashierTurn);

      return res.json({
        ok: true,
        newTurns,
        nextState: currentState,
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }

      console.error(formatRedactedServerLog('simsales-turn', error));
      const errObj = error as { status?: number; message?: string } | null;
      let status = typeof errObj?.status === 'number' ? errObj.status : 502;
      const rawMessage = typeof errObj?.message === 'string' ? errObj.message : '';

      try {
        const parsed = JSON.parse(rawMessage) as { error?: { code?: number } };
        if (typeof parsed?.error?.code === 'number') {
          status = parsed.error.code;
        }
      } catch {
        // Ignore non-JSON error messages
      }

      if (
        status === 401 ||
        status === 403 ||
        rawMessage.includes('API key not valid') ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('PERMISSION_DENIED')
      ) {
        next(
          new AppSecurityError(
            503,
            'GEMINI_CONFIG_ERROR',
            'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.'
          )
        );
        return;
      }
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        next(
          new AppSecurityError(
            429,
            'GEMINI_RATE_LIMIT',
            'Gemini API rate limit reached. Wait a moment or update your key in Settings > Secrets.'
          )
        );
        return;
      }
      if (status === 503) {
        next(
          new AppSecurityError(
            503,
            'GEMINI_SERVICE_UNAVAILABLE',
            'Gemini service is temporarily unavailable. Retry in a moment.'
          )
        );
        return;
      }

      next(
        new AppSecurityError(
          502,
          'SIMULATION_AGENT_ERROR',
          'Failed to execute Gemini agent turn. Check server Gemini configuration and retry.'
        )
      );
    }
  });

  return router;
}
