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

function githubHeaders(requireAuth: boolean): Record<string, string> | null {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (requireAuth && !token) return null;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'shopnexa-admin-server',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function registerAiEditorRoute(app: Express, requireAdminMiddleware: RequestHandler): void {
  app.get('/api/admin/github/status', requireAdminMiddleware, (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      githubConfigured: Boolean(process.env.GITHUB_TOKEN),
      renderHookConfigured: Boolean(process.env.RENDER_DEPLOY_HOOK_URL),
      databaseConfigured: Boolean(process.env.DATABASE_URL),
      defaultRepo: (process.env.GITHUB_REPO || '').trim(),
      defaultBranch: (process.env.GITHUB_BRANCH || 'main').trim(),
    });
  });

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
        (attachedImageUri ? `ATTACHED IMAGE URI: ${attachedImageUri}\n\n` : '') +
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

  app.get('/api/admin/github/files', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const rawRepo = typeof req.query.repo === 'string' && req.query.repo.trim() ? req.query.repo : process.env.GITHUB_REPO;
      const parsed = parseGitHubRepo(rawRepo);
      const branch =
        typeof req.query.branch === 'string' && req.query.branch.trim()
          ? req.query.branch.trim()
          : (process.env.GITHUB_BRANCH || 'main').trim();
      if (!parsed || !SAFE_BRANCH.test(branch)) {
        res.status(400).json({ error: 'Invalid GITHUB_REPO or branch.' });
        return;
      }
      const headers = githubHeaders(false);
      if (!headers) {
        res.status(503).json({ error: 'GITHUB_TOKEN is missing.' });
        return;
      }
      const ghRes = await fetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        { headers }
      );
      const data = (await ghRes.json()) as {
        message?: string;
        tree?: Array<{ path: string; type: string; size?: number }>;
      };
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: data.message || 'Failed to load repository files.' });
        return;
      }
      const files = (data.tree || [])
        .filter((item) => item.type === 'blob' && !item.path.includes('node_modules/') && !item.path.startsWith('.git/'))
        .slice(0, 300)
        .map((item) => ({ path: item.path, size: item.size || 0 }));
      res.json({ owner: parsed.owner, repo: parsed.repo, branch, files });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub fetch failed.' });
    }
  });

  app.get('/api/admin/github/file', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const rawRepo = typeof req.query.repo === 'string' && req.query.repo.trim() ? req.query.repo : process.env.GITHUB_REPO;
      const parsed = parseGitHubRepo(rawRepo);
      const branch =
        typeof req.query.branch === 'string' && req.query.branch.trim()
          ? req.query.branch.trim()
          : (process.env.GITHUB_BRANCH || 'main').trim();
      const filePath = req.query.path;
      if (!parsed || !SAFE_BRANCH.test(branch) || !isSafeRepoPath(filePath)) {
        res.status(400).json({ error: 'Invalid repo, branch, or file path.' });
        return;
      }
      const headers = githubHeaders(false);
      if (!headers) {
        res.status(503).json({ error: 'GITHUB_TOKEN is missing.' });
        return;
      }
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const ghRes = await fetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
        { headers }
      );
      const data = (await ghRes.json()) as {
        message?: string;
        content?: string;
        encoding?: string;
        sha?: string;
        path?: string;
        size?: number;
      };
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: data.message || 'Failed to load file.' });
        return;
      }
      if ((data.size || 0) > 450_000) {
        res.status(413).json({ error: 'File is too large to edit in browser (>450KB).' });
        return;
      }
      const content =
        data.encoding === 'base64' && typeof data.content === 'string'
          ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf-8')
          : '';
      res.json({ path: data.path || filePath, sha: data.sha || '', content });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load file.' });
    }
  });

  app.post('/api/admin/ai/edit-file', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        filePath?: unknown;
        content?: unknown;
        instruction?: unknown;
      };
      const filePath = typeof body.filePath === 'string' ? body.filePath.trim().slice(0, 200) : 'file';
      const content = typeof body.content === 'string' ? body.content.slice(0, 120_000) : '';
      const instruction = typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 1200) : '';
      if (!instruction) {
        res.status(400).json({ error: 'Instruction is required.' });
        return;
      }
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a careful senior full-stack code editor. Apply ONLY the requested edit while preserving existing code and functionality. Never hardcode API keys or secrets. Return valid JSON only with updatedContent (full updated file text) and summary (1 short sentence in Bengali).',
        input: `File: ${filePath}\nEdit request: ${instruction}\n\nCurrent content:\n${content}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              updatedContent: { type: 'string' },
              summary: { type: 'string' },
            },
            required: ['updatedContent', 'summary'],
          },
        },
      });
      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw) as { updatedContent?: string; summary?: string };
      res.json({
        updatedContent: typeof parsed.updatedContent === 'string' ? parsed.updatedContent : content,
        summary: String(parsed.summary || 'ফাইল আপডেট প্রস্তুত।').slice(0, 300),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI edit failed.';
      res.status(msg.includes('GEMINI_API_KEY') ? 503 : 500).json({ error: msg });
    }
  });

  app.post('/api/admin/github/push', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const headers = githubHeaders(true);
      if (!headers) {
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
        autoDeploy?: unknown;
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
      const ghRes = await fetch(
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contents/${encodedPath}`,
        {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message,
            content: Buffer.from(content, 'utf-8').toString('base64'),
            branch,
            ...(sha ? { sha } : {}),
          }),
        }
      );
      const data = (await ghRes.json()) as {
        message?: string;
        content?: { sha?: string };
        commit?: { sha?: string; html_url?: string };
      };
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: data.message || 'GitHub push failed.' });
        return;
      }

      let deployTriggered = false;
      if (Boolean(body.autoDeploy)) {
        const hookUrl = process.env.RENDER_DEPLOY_HOOK_URL?.trim();
        if (hookUrl && hookUrl.startsWith('https://api.render.com/deploy/')) {
          try {
            const renderRes = await fetch(hookUrl, { method: 'POST' });
            deployTriggered = renderRes.ok;
          } catch {
            deployTriggered = false;
          }
        }
      }

      res.json({
        ok: true,
        newSha: data.content?.sha || '',
        commitSha: data.commit?.sha || '',
        commitUrl: data.commit?.html_url || '',
        deployTriggered,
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
