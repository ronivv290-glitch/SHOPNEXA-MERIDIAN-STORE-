/**
 * Free Backup AI Provider Helper (Groq + OpenRouter Free).
 * Uses server-side environment variables only (GROQ_API_KEY, OPENROUTER_API_KEY).
 * Zero secrets are ever sent to the browser.
 */

export interface FreeAiProviderStatus {
  groqConfigured: boolean;
  openRouterConfigured: boolean;
}

export interface FreeAiBackupRequest {
  systemInstruction?: string;
  userPrompt: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  jsonMode?: boolean;
  maxTokens?: number;
}

export interface FreeAiBackupResult {
  text: string;
  provider: 'groq' | 'openrouter';
  model: string;
}

const GROQ_FREE_MODELS = [
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant',
] as const;
const OPENROUTER_FREE_MODELS = [
  'openrouter/free',
  'qwen/qwen-2.5-72b-instruct:free',
  'meta-llama/llama-3.3-70b-instruct:free',
] as const;

const PROVIDER_COOLDOWN_UNTIL = new Map<string, number>();

export function getFreeAiProviderStatus(): FreeAiProviderStatus {
  return {
    groqConfigured: Boolean((process.env.GROQ_API_KEY || '').trim()),
    openRouterConfigured: Boolean((process.env.OPENROUTER_API_KEY || '').trim()),
  };
}

/**
 * Safely extracts and parses the first valid JSON object from an LLM response,
 * handling markdown code fences and any accidental prose before/after the JSON.
 */
export function extractJsonObject<T = Record<string, any>>(raw: string): T | null {
  const input = String(raw || '').trim();
  if (!input) return null;

  const tryParse = (candidate: string): T | null => {
    try {
      const parsed = JSON.parse(candidate);
      return parsed && typeof parsed === 'object' ? (parsed as T) : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(input);
  if (direct) return direct;

  const fenced = input.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    const parsed = tryParse(fenced[1].trim());
    if (parsed) return parsed;
  }

  // Balanced brace scanner ignoring string literals
  const start = input.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const sliced = input.slice(start, i + 1);
        const parsed = tryParse(sliced);
        if (parsed) return parsed;
        break;
      }
    }
  }

  const last = input.lastIndexOf('}');
  if (last > start) {
    return tryParse(input.slice(start, last + 1));
  }
  return null;
}

function buildMessages(req: FreeAiBackupRequest): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  if (req.systemInstruction && req.systemInstruction.trim()) {
    messages.push({ role: 'system', content: req.systemInstruction.trim() });
  }
  if (Array.isArray(req.history)) {
    for (const turn of req.history.slice(-8)) {
      const content = String(turn?.text || '').trim();
      if (!content) continue;
      messages.push({
        role: turn.role === 'assistant' ? 'assistant' : 'user',
        content: content.slice(0, 1200),
      });
    }
  }
  messages.push({ role: 'user', content: req.userPrompt });
  return messages;
}

async function callOpenAiCompatibleChat(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  jsonMode?: boolean;
  maxTokens?: number;
  extraHeaders?: Record<string, string>;
}): Promise<string> {
  const sendRequest = async (useJsonFormat: boolean): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const body: Record<string, unknown> = {
        model: params.model,
        messages: params.messages,
        temperature: 0.25,
        max_tokens: params.maxTokens || 4096,
      };
      if (useJsonFormat) {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetch(params.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
          ...(params.extraHeaders || {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const data: any = await res.json().catch(() => null);
      if (!res.ok) {
        const errMsg = data?.error?.message || `HTTP ${res.status}`;
        const err: any = new Error(errMsg);
        err.status = res.status;
        throw err;
      }

      const content = data?.choices?.[0]?.message?.content;
      const text = typeof content === 'string' ? content.trim() : '';
      if (!text) {
        throw new Error('Empty response from backup provider');
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await sendRequest(Boolean(params.jsonMode));
  } catch (err: any) {
    // Some free OpenRouter/Groq models reject response_format: json_object with 400
    if (params.jsonMode && err?.status === 400) {
      return await sendRequest(false);
    }
    throw err;
  }
}

export async function generateWithFreeBackupProviders(
  req: FreeAiBackupRequest
): Promise<FreeAiBackupResult | null> {
  const messages = buildMessages(req);
  const now = Date.now();

  const tryCooldown = (key: string, status?: number) => {
    if (status === 429) {
      PROVIDER_COOLDOWN_UNTIL.set(key, Date.now() + 2 * 60 * 1000);
    } else if (status === 413) {
      // Do not long-cooldown on payload-size rejection — smaller follow-up prompts will succeed
      PROVIDER_COOLDOWN_UNTIL.set(key, Date.now() + 15 * 1000);
    } else if (status === 404 || status === 402 || status === 403) {
      PROVIDER_COOLDOWN_UNTIL.set(key, Date.now() + 15 * 60 * 1000);
    }
  };

  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    for (const model of GROQ_FREE_MODELS) {
      const key = `groq:${model}`;
      if ((PROVIDER_COOLDOWN_UNTIL.get(key) || 0) > now) continue;
      try {
        const text = await callOpenAiCompatibleChat({
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: groqKey,
          model,
          messages,
          jsonMode: req.jsonMode,
          maxTokens: req.maxTokens,
        });
        PROVIDER_COOLDOWN_UNTIL.delete(key);
        return { text, provider: 'groq', model };
      } catch (err: any) {
        tryCooldown(key, err?.status);
        // continue to next free model/provider
      }
    }
  }

  const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (openRouterKey) {
    for (const model of OPENROUTER_FREE_MODELS) {
      const key = `openrouter:${model}`;
      if ((PROVIDER_COOLDOWN_UNTIL.get(key) || 0) > now) continue;
      try {
        const text = await callOpenAiCompatibleChat({
          endpoint: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: openRouterKey,
          model,
          messages,
          jsonMode: req.jsonMode,
          maxTokens: req.maxTokens,
          extraHeaders: {
            'HTTP-Referer': process.env.APP_URL || 'https://shopnexa-meridian-store-ryad.onrender.com',
            'X-Title': 'SHOPNEXA MERIDIAN STORE',
          },
        });
        PROVIDER_COOLDOWN_UNTIL.delete(key);
        return { text, provider: 'openrouter', model };
      } catch (err: any) {
        tryCooldown(key, err?.status);
        // continue to next free model
      }
    }
  }

  return null;
}
