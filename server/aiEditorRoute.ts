import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { requireAdmin } from './security.ts';
import { db, DB_PATH, checkpointDatabase, syncDatabaseToCloudNow } from './db.ts';
import fetch from 'node-fetch';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI(GEMINI_API_KEY);

export function mountAiEditorRoute(app: Express) {
  app.post('/api/admin/ai-editor', requireAdmin, async (req: Request, res: Response) => {
    try {
      const { prompt, storeSnapshot } = req.body;
      if (!GEMINI_API_KEY) {
        res.status(500).json({ ok: false, error: 'GEMINI_API_KEY is not configured in Render environment variables.' });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `You are an expert AI store builder for SHOPNEXA MERIDIAN STORE. Store Snapshot: ${JSON.stringify(storeSnapshot || {})} User Prompt: ${prompt}`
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

export function registerAiEditorRoute(app: Express) {
  return mountAiEditorRoute(app);
}
