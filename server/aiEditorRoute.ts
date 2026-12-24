import type { Express, NextFunction, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

export async function handleAiEditor(req: Request, res: Response) {
  try {
    const { prompt, currentContent } = req.body || {};
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `You are an expert full-stack AI website editor for SHOPNEXA MERIDIAN STORE. Modify the requested content based on the prompt. Prompt: ${prompt}. Current Content: ${currentContent}`,
            },
          ],
        },
      ],
    });

    res.json({ success: true, result: response.text });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'AI Editor error';
    res.status(500).json({ error: message });
  }
}

export function registerAiEditorRoute(
  app: Express,
  requireAdminMiddleware: Middleware = (_req, _res, next) => next()
): void {
  app.post('/api/ai-editor', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is missing in environment variables.' });
      }

      const {
        prompt = '',
        snapshot = {},
        attachedImageUri = '',
        systemInstruction = '',
        actionTypes = ['none'],
      } = req.body || {};

      if (!String(prompt).trim()) {
        return res.status(400).json({ error: 'Prompt is required.' });
      }

      const fullPrompt =
        `CURRENT STORE SNAPSHOT (JSON):\n${JSON.stringify(snapshot)}\n\n` +
        (attachedImageUri
          ? `ATTACHED IMAGE URI (use verbatim if setting logo or product photo): ${attachedImageUri}\n\n`
          : '') +
        `ADMIN INSTRUCTION:\n${prompt}`;

      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: fullPrompt,
        config: {
          systemInstruction: String(systemInstruction || ''),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              actionType: {
                type: Type.STRING,
                enum: Array.isArray(actionTypes) && actionTypes.length > 0 ? actionTypes.map(String) : ['none'],
              },
              summary: { type: Type.STRING },
              settingsPatchJson: { type: Type.STRING },
              productPatchJson: { type: Type.STRING },
              entityPatchJson: { type: Type.STRING },
            },
            required: ['reply', 'actionType'],
          },
          maxOutputTokens: 8192,
        },
      });

      const rawJson = (response.text || '').trim();
      if (!rawJson) {
        return res.status(502).json({ error: 'Gemini returned an empty response.' });
      }

      return res.json({ rawJson });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Server error';
      return res.status(500).json({ error: message });
    }
  });
}
