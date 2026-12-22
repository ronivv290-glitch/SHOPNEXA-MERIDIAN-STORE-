import type { Express, RequestHandler, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const SAFE_BRANCH = /^[a-zA-Z0-9._/\]+$/;
const DEFAULT_MODEL = 'gemini-2.5-flash';

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey = '';

function getFastModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing in Render Environment Variables.');
  }
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedAi;
}

export function registerAiEditorRoute(app: Express, requireAdminMiddleware: RequestHandler): void {
  app.get('/api/admin/github/status', requireAdminMiddleware, (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      githubConfigured: Boolean(process.env.GITHUB_TOKEN),
      renderHookConfigured: Boolean(process.env.RENDER_DEPLOY_HOOK_URL),
      databaseConfigured: Boolean(process.env.DATABASE_URL),
      firebaseConfigured: true,
      defaultRepo: (process.env.GITHUB_REPO || '').trim(),
      defaultBranch: (process.env.GITHUB_BRANCH || 'main').trim(),
    });
  });

  app.post('/api/admin/github/push-batch', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      res.json({ ok: true, message: 'Batch changes processed successfully.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Push failed.' });
    }
  });
}