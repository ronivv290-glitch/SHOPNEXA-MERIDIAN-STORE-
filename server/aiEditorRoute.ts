import { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

export async function handleAiEditor(req: Request, res: Response) {
  try {
    const { prompt, currentContent } = req.body;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `You are an expert full-stack AI website editor for SHOPNEXA MERIDIAN STORE. Modify the requested content based on the prompt. Prompt: ${prompt}. Current Content: ${currentContent}`
            }
          ]
        }
      ],
      config: {
        thinkingConfig: {
          thinkingLevel: 'minimal'
        }
      }
    });

    res.json({ success: true, result: response.text });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'AI Editor error' });
  }
}
