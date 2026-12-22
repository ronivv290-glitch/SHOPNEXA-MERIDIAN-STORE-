import type { Express, Request, Response, RequestHandler } from 'express';
import { GoogleGenAI } from '@google/genai';
import { requireAdmin } from './security.ts';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

export function mountAiEditorRoute(app: Express) {
  app.post('/api/admin/ai-editor', requireAdmin, async (req: Request, res: Response) => {
    try {
      const { prompt, storeSnapshot } = req.body;
      if (!GEMINI_API_KEY) {
        res.status(500).json({ ok: false, error: 'GEMINI_API_KEY is not configured in Render environment variables.' });
        return;
      }
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `You are an expert AI store builder and assistant for SHOPNEXA MERIDIAN STORE. Store Snapshot: ${JSON.stringify(storeSnapshot || {})} User Prompt: ${prompt}`
              }
            ]
          }
        ]
      });
      res.json({ ok: true, text: response.text });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'AI request failed' });
    }
  });
}

export function registerAiEditorRoute(app: Express, _requireAdminMiddleware?: RequestHandler) {
  return mountAiEditorRoute(app);
}