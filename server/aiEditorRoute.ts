import type { Express, RequestHandler, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const SAFE_BRANCH = /^[a-zA-Z0-9._/\-]+$/;
const CODE_EXT = /\.(ts|tsx|js|jsx|json|css|html|yaml|yml|md)$/i;
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_THINKING = new Set(['minimal', 'low', 'medium']);
const TREE_CACHE_TTL_MS = 60_000;

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey = '';
const treeCache = new Map<string, { expiresAt: number; files: Array<{ path: string; size: number }> }>();

const getFastModel = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
const getThinkingLevel = (): 'minimal' | 'low' | 'medium' => {
  const raw = process.env.GEMINI_THINKING_LEVEL?.trim().toLowerCase() || '';
  return ALLOWED_THINKING.has(raw) ? (raw as 'minimal' | 'low' | 'medium') : 'minimal';
};

function parseGitHubRepo(raw: unknown): { owner: string; repo: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '').replace(/\.git$/, '');
  const m = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)$/i);
  const pair = m ? [m[1], m[2]] : trimmed.split('/');
  if (pair.length !== 2 || !SAFE_SEGMENT.test(pair[0]) || !SAFE_SEGMENT.test(pair[1])) return null;
  return { owner: pair[0], repo: pair[1] };
}

function isSafeRepoPath(filePath: unknown): filePath is string {
  if (typeof filePath !== 'string') return false;
  const clean = filePath.trim();
  if (!clean || clean.length > 300 || clean.startsWith('/') || clean.includes('\\') || clean.includes('\0')) return false;
  return clean.split('/').every((p) => p.length > 0 && p !== '.' && p !== '..');
}

function encodeBranchRef(branch: string): string {
  return branch.split('/').map(encodeURIComponent).join('/');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is missing in Render Environment Variables.');
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedAi = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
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
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

const clearTreeCache = (o: string, r: string, b: string) => treeCache.delete(`${o}/${r}@${b}`);

async function fetchRepoTree(owner: string, repo: string, branch: string, headers: Record<string, string>, forceRefresh = false) {
  const key = `${owner}/${repo}@${branch}`;
  const hit = treeCache.get(key);
  if (!forceRefresh && hit && hit.expiresAt > Date.now()) return hit.files;
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, { headers });
  const data = (await res.json()) as { message?: string; tree?: Array<{ path: string; type: string; size?: number }> };
  if (!res.ok) throw new Error(data.message || 'Failed to load repository files.');
  const files = (data.tree || [])
    .filter((i) => i.type === 'blob' && !i.path.includes('node_modules/') && !i.path.startsWith('.git/'))
    .slice(0, 300)
    .map((i) => ({ path: i.path, size: i.size || 0 }));
  treeCache.set(key, { expiresAt: Date.now() + TREE_CACHE_TTL_MS, files });
  return files;
}

async function fetchRepoFileText(owner: string, repo: string, branch: string, filePath: string, headers: Record<string, string>) {
  const enc = filePath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${enc}?ref=${encodeURIComponent(branch)}`, { headers });
  if (!res.ok) return null;
  const data = (await res.json()) as { content?: string; encoding?: string; sha?: string; path?: string; size?: number };
  if ((data.size || 0) > 120_000) return null;
  const content = data.encoding === 'base64' && typeof data.content === 'string'
    ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf-8') : '';
  return { path: data.path || filePath, sha: data.sha || '', content };
}

async function triggerRenderHook(autoDeploy: unknown): Promise<boolean> {
  if (!autoDeploy) return false;
  const hookUrl = process.env.RENDER_DEPLOY_HOOK_URL?.trim();
  if (!hookUrl || !hookUrl.startsWith('https://api.render.com/deploy/')) return false;
  try { return (await fetch(hookUrl, { method: 'POST' })).ok; } catch { return false; }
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

  app.post('/api/ai-editor', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { prompt?: unknown; snapshot?: unknown; attachedImageUri?: unknown; systemInstruction?: unknown; actionTypes?: unknown };
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) { res.status(400).json({ error: 'Prompt is required.' }); return; }
      const actionTypes = Array.isArray(body.actionTypes) && body.actionTypes.length > 0 ? body.actionTypes.map(String) : ['none'];
      const systemInstruction = typeof body.systemInstruction === 'string' && body.systemInstruction.trim()
        ? body.systemInstruction.trim() : 'You are a concise e-commerce store admin editor. Return valid JSON only.';
      const img = typeof body.attachedImageUri === 'string' ? body.attachedImageUri.trim() : '';
      const fullPrompt = `CURRENT STORE SNAPSHOT (JSON):\n${JSON.stringify(body.snapshot || {})}\n\n${img ? `ATTACHED IMAGE URI: ${img}\n\n` : ''}ADMIN INSTRUCTION:\n${prompt}`;
      const interaction = await getGeminiClient().interactions.create({
        model: getFastModel(),
        store: false,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: getThinkingLevel() },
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
      if (!rawJson) { res.status(502).json({ error: 'Gemini returned an empty response.' }); return; }
      res.json({ rawJson });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Server error';
      res.status(msg.includes('GEMINI_API_KEY') ? 503 : 500).json({ error: msg });
    }
  });

  app.post('/api/admin/ai/chat', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { message?: unknown; history?: unknown; repo?: unknown; branch?: unknown };
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
      if (!message) { res.status(400).json({ error: 'মেসেজ লিখুন।' }); return; }
      const ai = getGeminiClient();
      const parsed = parseGitHubRepo(body.repo || process.env.GITHUB_REPO);
      const branch = typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : (process.env.GITHUB_BRANCH || 'main').trim();
      const headers = githubHeaders(false);
      let codeFiles: string[] = [];
      let loadedFiles: Array<{ path: string; content: string }> = [];

      if (parsed && SAFE_BRANCH.test(branch) && headers) {
        try {
          const allFiles = await fetchRepoTree(parsed.owner, parsed.repo, branch, headers);
          codeFiles = allFiles.filter((f) => CODE_EXT.test(f.path) && f.size > 0 && f.size <= 110_000).map((f) => f.path);
          const pick = await ai.interactions.create({
            model: getFastModel(),
            store: false,
            generation_config: { thinking_level: 'minimal' },
            system_instruction: 'Select up to 4 relevant file paths from the list. Return JSON { paths: string[] }.',
            input: `User request: ${message}\n\nFiles:\n${codeFiles.slice(0, 120).join('\n')}`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: { type: 'object', properties: { paths: { type: 'array', items: { type: 'string' } } }, required: ['paths'] },
            },
          });
          const picked = (JSON.parse(pick.output_text?.trim() || '{}') as { paths?: unknown[] }).paths || [];
          const valid = picked.filter((p): p is string => typeof p === 'string' && isSafeRepoPath(p) && codeFiles.includes(p)).slice(0, 4);
          const results = await Promise.all(valid.map((p) => fetchRepoFileText(parsed.owner, parsed.repo, branch, p, headers)));
          loadedFiles = results.filter((r): r is { path: string; sha: string; content: string } => Boolean(r)).map((r) => ({ path: r.path, content: r.content.slice(0, 35_000) }));
        } catch (repoErr) {
          console.warn('[aiEditorRoute] Failed to load repository context:', repoErr instanceof Error ? repoErr.message : repoErr);
        }
      }

      const historyList = Array.isArray(body.history)
        ? body.history.slice(-6).filter((h): h is { role: string; text: string } => Boolean(h && typeof h.role === 'string' && typeof h.text === 'string'))
            .map((h) => `${h.role === 'user' ? 'Admin' : 'Assistant'}: ${h.text.slice(0, 600)}`).join('\n')
        : '';
      const filesContext = loadedFiles.length ? loadedFiles.map((f) => `--- FILE: ${f.path} ---\n${f.content}`).join('\n\n') : '(No files loaded.)';

      const solve = await ai.interactions.create({
        model: getFastModel(),
        store: false,
        generation_config: { thinking_level: getThinkingLevel() },
        system_instruction: 'You are a friendly senior full-stack AI developer for SHOPNEXA MERIDIAN STORE. Always reply in clear natural Bengali (keep code/paths in English). Return valid JSON { reply, commitMessage, changes: [{ path, action: "update"|"create", reason, content }] }. Never hardcode API keys.',
        input: `History:\n${historyList || '(none)'}\n\nFiles:\n${codeFiles.slice(0, 120).join('\n')}\n\nAdmin: ${message}\n\nContents:\n${filesContext}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              commitMessage: { type: 'string' },
              changes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { path: { type: 'string' }, action: { type: 'string', enum: ['update', 'create'] }, reason: { type: 'string' }, content: { type: 'string' } },
                  required: ['path', 'action', 'reason', 'content'],
                },
              },
            },
            required: ['reply', 'commitMessage', 'changes'],
          },
        },
      });

      const resp = JSON.parse(solve.output_text?.trim() || '{}') as {
        reply?: string; commitMessage?: string; changes?: Array<{ path?: string; action?: string; reason?: string; content?: string }>;
      };
      const changes = Array.isArray(resp.changes)
        ? resp.changes.filter((c) => isSafeRepoPath(c.path) && typeof c.content === 'string' && c.content.length > 0).slice(0, 5)
            .map((c) => ({ path: String(c.path).trim(), action: c.action === 'create' ? ('create' as const) : ('update' as const), reason: String(c.reason || '').slice(0, 240), content: String(c.content) }))
        : [];
      res.json({ reply: String(resp.reply || 'আমি অনুরোধটি দেখেছি।').slice(0, 4000), commitMessage: String(resp.commitMessage || 'Apply Gemini AI fix').slice(0, 180), inspectedFiles: loadedFiles.map((f) => f.path), changes });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI chat error';
      res.status(msg.includes('GEMINI_API_KEY') ? 503 : 500).json({ error: msg });
    }
  });

  app.get('/api/admin/github/files', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const parsed = parseGitHubRepo(typeof req.query.repo === 'string' && req.query.repo.trim() ? req.query.repo : process.env.GITHUB_REPO);
      const branch = typeof req.query.branch === 'string' && req.query.branch.trim() ? req.query.branch.trim() : (process.env.GITHUB_BRANCH || 'main').trim();
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      if (!parsed || !SAFE_BRANCH.test(branch)) { res.status(400).json({ error: 'Invalid GITHUB_REPO or branch.' }); return; }
      const headers = githubHeaders(false);
      if (!headers) { res.status(503).json({ error: 'GITHUB_TOKEN is missing.' }); return; }
      res.json({ owner: parsed.owner, repo: parsed.repo, branch, files: await fetchRepoTree(parsed.owner, parsed.repo, branch, headers, forceRefresh) });
    } catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub fetch failed.' }); }
  });

  app.get('/api/admin/github/file', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const parsed = parseGitHubRepo(typeof req.query.repo === 'string' && req.query.repo.trim() ? req.query.repo : process.env.GITHUB_REPO);
      const branch = typeof req.query.branch === 'string' && req.query.branch.trim() ? req.query.branch.trim() : (process.env.GITHUB_BRANCH || 'main').trim();
      if (!parsed || !SAFE_BRANCH.test(branch) || !isSafeRepoPath(req.query.path)) { res.status(400).json({ error: 'Invalid repo, branch, or file path.' }); return; }
      const headers = githubHeaders(false);
      if (!headers) { res.status(503).json({ error: 'GITHUB_TOKEN is missing.' }); return; }
      const loaded = await fetchRepoFileText(parsed.owner, parsed.repo, branch, req.query.path, headers);
      if (!loaded) { res.status(404).json({ error: 'File not found or too large.' }); return; }
      res.json(loaded);
    } catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load file.' }); }
  });

  app.post('/api/admin/ai/edit-file', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as { filePath?: unknown; content?: unknown; instruction?: unknown };
      const filePath = typeof body.filePath === 'string' ? body.filePath.trim().slice(0, 200) : 'file';
      const content = typeof body.content === 'string' ? body.content.slice(0, 120_000) : '';
      const instruction = typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 1200) : '';
      if (!instruction) { res.status(400).json({ error: 'Instruction is required.' }); return; }
      const interaction = await getGeminiClient().interactions.create({
        model: getFastModel(),
        store: false,
        generation_config: { thinking_level: getThinkingLevel() },
        system_instruction: 'Apply ONLY the requested edit while preserving existing code. Never hardcode secrets. Return JSON { updatedContent, summary (1 short Bengali sentence) }.',
        input: `File: ${filePath}\nEdit: ${instruction}\n\n${content}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: { type: 'object', properties: { updatedContent: { type: 'string' }, summary: { type: 'string' } }, required: ['updatedContent', 'summary'] },
        },
      });
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as { updatedContent?: string; summary?: string };
      res.json({ updatedContent: typeof parsed.updatedContent === 'string' ? parsed.updatedContent : content, summary: String(parsed.summary || 'ফাইল আপডেট প্রস্তুত।').slice(0, 300) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI edit failed.';
      res.status(msg.includes('GEMINI_API_KEY') ? 503 : 500).json({ error: msg });
    }
  });

  app.post('/api/admin/github/push-batch', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const headers = githubHeaders(true);
      if (!headers) { res.status(503).json({ error: 'GITHUB_TOKEN is missing.' }); return; }
      const body = (req.body || {}) as { repo?: unknown; branch?: unknown; message?: unknown; autoDeploy?: unknown; changes?: unknown };
      const parsed = parseGitHubRepo(body.repo || process.env.GITHUB_REPO);
      const branch = typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : (process.env.GITHUB_BRANCH || 'main').trim();
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 200) : '';
      if (!parsed || !SAFE_BRANCH.test(branch) || !message || !Array.isArray(body.changes) || !body.changes.length) {
        res.status(400).json({ error: 'Invalid repo, branch, commit message, or changes.' });
        return;
      }
      const changes: Array<{ path: string; content: string; action: 'update' | 'create' | 'delete' }> = [];
      for (const item of body.changes.slice(0, 12) as Array<{ path?: unknown; content?: unknown; action?: unknown }>) {
        if (!isSafeRepoPath(item.path)) { res.status(400).json({ error: 'Invalid file path in changes.' }); return; }
        changes.push({
          path: item.path.trim(),
          content: typeof item.content === 'string' ? item.content : '',
          action: item.action === 'delete' ? 'delete' : item.action === 'create' ? 'create' : 'update',
        });
      }
      const base = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`;
      const encodedBranch = encodeBranchRef(branch);
      const jh = { ...headers, 'Content-Type': 'application/json' };

      const refRes = await fetch(`${base}/git/ref/heads/${encodedBranch}`, { headers });
      const refData = (await refRes.json()) as { object?: { sha?: string }; message?: string };
      if (!refRes.ok || !refData.object?.sha) {
        res.status(400).json({ error: refData.message || 'Branch ref not found.' });
        return;
      }
      const headSha = refData.object.sha;

      const cRes = await fetch(`${base}/git/commits/${headSha}`, { headers });
      const cInfo = (await cRes.json()) as { tree?: { sha?: string }; message?: string };
      if (!cRes.ok || !cInfo.tree?.sha) {
        res.status(400).json({ error: cInfo.message || 'Base tree not found.' });
        return;
      }

      const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string | null }> = [];
      for (const ch of changes) {
        if (ch.action === 'delete') {
          treeEntries.push({ path: ch.path, mode: '100644', type: 'blob', sha: null });
          continue;
        }
        const blobRes = await fetch(`${base}/git/blobs`, {
          method: 'POST',
          headers: jh,
          body: JSON.stringify({ content: ch.content, encoding: 'utf-8' }),
        });
        const blob = (await blobRes.json()) as { sha?: string; message?: string };
        if (!blobRes.ok || !blob.sha) {
          res.status(500).json({ error: blob.message || `Failed uploading ${ch.path}` });
          return;
        }
        treeEntries.push({ path: ch.path, mode: '100644', type: 'blob', sha: blob.sha });
      }

      const treeRes = await fetch(`${base}/git/trees`, {
        method: 'POST',
        headers: jh,
        body: JSON.stringify({ base_tree: cInfo.tree.sha, tree: treeEntries }),
      });
      const tree = (await treeRes.json()) as { sha?: string; message?: string };
      if (!treeRes.ok || !tree.sha) {
        res.status(500).json({ error: tree.message || 'Failed creating tree.' });
        return;
      }

      const newCommitRes = await fetch(`${base}/git/commits`, {
        method: 'POST',
        headers: jh,
        body: JSON.stringify({ message, tree: tree.sha, parents: [headSha] }),
      });
      const newCommit = (await newCommitRes.json()) as { sha?: string; html_url?: string; message?: string };
      if (!newCommitRes.ok || !newCommit.sha) {
        res.status(500).json({ error: newCommit.message || 'Failed creating commit.' });
        return;
      }

      const updateRefRes = await fetch(`${base}/git/refs/heads/${encodedBranch}`, {
        method: 'PATCH',
        headers: jh,
        body: JSON.stringify({ sha: newCommit.sha, force: false }),
      });
      const updateRef = (await updateRefRes.json()) as { message?: string };
      if (!updateRefRes.ok) {
        res.status(500).json({ error: updateRef.message || 'Failed updating branch ref.' });
        return;
      }

      clearTreeCache(parsed.owner, parsed.repo, branch);
      const deployTriggered = await triggerRenderHook(body.autoDeploy);
      res.json({
        ok: true,
        owner: parsed.owner,
        repo: parsed.repo,
        branch,
        commitSha: newCommit.sha,
        commitUrl: newCommit.html_url || `https://github.com/${parsed.owner}/${parsed.repo}/commit/${newCommit.sha}`,
        pushedCount: changes.length,
        deployTriggered,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub push failed.' });
    }
  });
}
