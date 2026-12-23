import { Request, Response } from 'express';

export async function handleAiEditor(req: Request, res: Response) {
  try {
    res.json({ success: true, message: 'AI Editor route updated successfully.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'AI Editor error' });
  }
}
