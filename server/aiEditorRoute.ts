import type { Express, RequestHandler, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const SAFE_BRANCH = /^[a-zA-Z0-9._/\-]+$/;

function parseGitHubRepo(raw: unknown): { owner: string; repo: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '').replace(/\.git$/, '');
  const fromUrl = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)$/i);
  const pair = fromUrl ? [fromUrl[1], fromUrl[2]] : trimmed.split('/');
  if (pair.length !== 2) return null;
  const [owner, repo] = pair;
  if (!SAFE_SEGMENT.test(owner) || !SAFE_SEGMENT.test(repo)) return null;
  return { owner, repo };
}

function isSafeRepoPath(filePath: unknown): filePath is string {
  if (typeof filePath !== 'string') return false;
  const clean = filePath.trim();
  if (!clean || clean.length > 300) return false;
  if (clean.startsWith('/') || clean.includes('\\') || clean.includes('\0')) return false;
  return clean.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing in Render Environment Variables.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function registerAiEditorRoute(app: Express, requireAdminMiddleware: RequestHandler): void {
  app.post('/api/ai-editor', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        prompt?: unknown;
        snapshot?: unknown;
        attachedImageUri?: unknown;
        systemInstruction?: unknown;
        actionTypes?: unknown;
      };
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const actionTypes =
        Array.isArray(body.actionTypes) && body.actionTypes.length > 0
          ? body.actionTypes.map((a) => String(a))
          : ['none'];
      const systemInstruction =
        typeof body.systemInstruction === 'string' && body.systemInstruction.trim()
          ? body.systemInstruction.trim()
          : 'You are a concise e-commerce store admin editor. Return valid JSON only matching the requested schema.';
      const attachedImageUri = typeof body.attachedImageUri === 'string' ? body.attachedImageUri.trim() : '';

      const fullPrompt =
        `CURRENT STORE SNAPSHOT (JSON):\n${JSON.stringify(body.snapshot || {})}\n\n` +
        (attachedImageUri ? `ATTACHED IMAGE URI (use verbatim if setting logo or product photo): ${attachedImageUri}\n\n` : '') +
        `ADMIN INSTRUCTION:\n${prompt}`;

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: systemInstruction,
        input: fullPrompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              actionType: { type: 'string', enum: actionTypes },
              summary: { type: 'string' },
              settingsPatchJson: { type: 'string' },
              productPatchJson: { type: 'string' },
              entityPatchJson: { type: 'string' },
            },
            required: ['reply', 'actionType'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '';
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }
      res.json({ rawJson });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Server error';
      res.status(msg.includes('GEMINI_API_KEY') ? 503 : 500).json({ error: msg });
    }
  });

  app.post('/api/admin/github/push', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const token = process.env.GITHUB_TOKEN?.trim();
      if (!token) {
        res.status(503).json({ error: 'GITHUB_TOKEN is missing in Render Environment Variables.' });
        return;
      }
      const body = (req.body || {}) as {
        repo?: unknown;
        branch?: unknown;
        path?: unknown;
        content?: unknown;
        sha?: unknown;
        message?: unknown;
      };
      const parsed = parseGitHubRepo(body.repo || process.env.GITHUB_REPO);
      const branch =
        typeof body.branch === 'string' && body.branch.trim()
          ? body.branch.trim()
          : (process.env.GITHUB_BRANCH || 'main').trim();
      const content = typeof body.content === 'string' ? body.content : null;
      const sha = typeof body.sha === 'string' ? body.sha.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 200) : '';

      if (!parsed || !SAFE_BRANCH.test(branch) || !isSafeRepoPath(body.path) || content === null || !message) {
        res.status(400).json({ error: 'Invalid repo, branch, file path, content, or commit message.' });
        return;
      }

      const encodedPath = body.path.split('/').map(encodeURIComponent).join('/');
      const url = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contents/${encodedPath}`;
      const ghRes = await fetch(url, {
        method: 'PUT',
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'shopnexa-admin-server',
        },
        body: JSON.stringify({
          message,
          content: Buffer.from(content, 'utf-8').toString('base64'),
          branch,
          ...(sha ? { sha } : {}),
        }),
      });
      const data = (await ghRes.json()) as {
        message?: string;
        content?: { sha?: string };
        commit?: { sha?: string; html_url?: string };
      };
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: data.message || 'GitHub push failed.' });
        return;
      }
      res.json({
        ok: true,
        newSha: data.content?.sha || '',
        commitSha: data.commit?.sha || '',
        commitUrl: data.commit?.html_url || '',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub push failed.' });
    }
  });

  app.post('/api/admin/render/deploy', requireAdminMiddleware, async (_req: Request, res: Response) => {
    try {
      const hookUrl = process.env.RENDER_DEPLOY_HOOK_URL?.trim();
      if (!hookUrl || !hookUrl.startsWith('https://api.render.com/deploy/')) {
        res.status(503).json({ error: 'RENDER_DEPLOY_HOOK_URL is missing or invalid in Render Environment Variables.' });
        return;
      }
      const renderRes = await fetch(hookUrl, { method: 'POST' });
      if (!renderRes.ok) {
        res.status(renderRes.status).json({ error: 'Failed to trigger Render deploy hook.' });
        return;
      }
      res.json({ ok: true, message: 'Render deploy triggered.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Render deploy failed.' });
    }
  });
}
