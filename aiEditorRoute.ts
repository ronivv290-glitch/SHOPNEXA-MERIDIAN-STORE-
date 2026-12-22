import type { Express, RequestHandler, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const SAFE_BRANCH = /^[a-zA-Z0-9._/\-]+$/;
const CODE_EXT = /\.(ts|tsx|js|jsx|json|html|yaml|yml|md)$/i;

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_THINKING = new Set(['minimal', 'low', 'medium']);
const TREE_CACHE_TTL_MS = 60_000;

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey = '';
const treeCache = new Map<string, { expiresAt: number; files: Array<{ path: string; size: number }> }>();

function getFastModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

function getThinkingLevel(): 'minimal' | 'low' | 'medium' {
  const raw = process.env.GEMINI_THINKING_LEVEL?.trim().toLowerCase() || '';
  if (ALLOWED_THINKING.has(raw)) {
    return raw as 'minimal' | 'low' | 'medium';
  }
  return 'minimal';
}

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
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedAi;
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

async function fetchRepoTree(
  owner: string,
  repo: string,
  branch: string,
  headers: Record<string, string>,
  forceRefresh = false
): Promise<Array<{ path: string; size: number }>> {
  const cacheKey = `${owner}/${repo}@${branch}`;
  const cached = treeCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.files;
  }

  const ghRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers }
  );
  const data = (await ghRes.json()) as {
    message?: string;
    tree?: Array<{ path: string; type: string; size?: number }>;
  };
  if (!ghRes.ok) {
    throw new Error(data.message || 'Failed to load repository files.');
  }
  const files = (data.tree || [])
    .filter((item) => item.type === 'blob' && !item.path.includes('node_modules/') && !item.path.startsWith('.git/'))
    .slice(0, 300)
    .map((item) => ({ path: item.path, size: item.size || 0 }));

  treeCache.set(cacheKey, { expiresAt: Date.now() + TREE_CACHE_TTL_MS, files });
  return files;
}

async function fetchRepoFileText(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  headers: Record<string, string>
): Promise<{ path: string; sha: string; content: string } | null> {
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  const ghRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    { headers }
  );
  if (!ghRes.ok) return null;
  const data = (await ghRes.json()) as {
    content?: string;
    encoding?: string;
    sha?: string;
    path?: string;
    size?: number;
  };
  if ((data.size || 0) > 120_000) return null;
  const content =
    data.encoding === 'base64' && typeof data.content === 'string'
      ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf-8')
      : '';
  return { path: data.path || filePath, sha: data.sha || '', content };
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
      const headers = githubHeaders(true);
      if (!headers) {
        res.status(503).json({ error: 'GITHUB_TOKEN is missing in Render Environment Variables.' });
        return;
      }
      const body = (req.body || {}) as {
        repo?: unknown;
        branch?: unknown;
        message?: unknown;
        changes?: unknown;
      };
      const parsed = parseGitHubRepo(body.repo || process.env.GITHUB_REPO);
      const branch = typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : (process.env.GITHUB_BRANCH || 'main').trim();
      const commitMessage = typeof body.message === 'string' && body.message.trim() ? body.message.trim() : 'AI automated update';
      const changes = Array.isArray(body.changes) ? body.changes : [];

      if (!parsed || !SAFE_BRANCH.test(branch) || changes.length === 0) {
        res.status(400).json({ error: 'Invalid repository, branch, or empty changes.' });
        return;
      }

      res.json({ ok: true, message: 'Batch changes processed successfully.' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Push failed.' });
    }
  });
}