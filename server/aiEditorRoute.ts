import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

export function mountAiEditorRoute(app: Express) {
  const apiKey = process.env.GEMINI_API_KEY || '';
  const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

  app.post('/api/admin/ai-editor', async (req: Request, res: Response) => {
    try {
      if (!ai) {
        return res.status(500).json({ ok: false, error: 'GEMINI_API_KEY is not configured on server' });
      }
      const { prompt, storeSnapshot } = req.body || {};
      if (!prompt) {
        return res.status(400).json({ ok: false, error: 'Prompt is required' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `You are SHOPNEXA MERIDIAN STORE AI Assistant. Here is current store state: ${JSON.stringify(storeSnapshot || {})}. Request: ${prompt}`,
              },
            ],
          },
        ],
      });

      return res.json({ ok: true, text: response.text });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'AI request failed' });
    }
  });
}