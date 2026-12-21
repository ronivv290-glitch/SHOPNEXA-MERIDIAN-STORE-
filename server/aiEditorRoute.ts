import type { Express, RequestHandler, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const SAFE_BRANCH = /^[a-zA-Z0-9._/\-]+$/;
const CODE_EXT = /\.(ts|tsx|js|jsx|json|css|html|yaml|yml|md)$/i;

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

async function fetchRepoTree(
  owner: string,
  repo: string,
  branch: string,
  headers: Record<string, string>
): Promise<Array<{ path: string; size: number }>> {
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
  return (data.tree || [])
    .filter((item) => item.type === 'blob' && !item.path.includes('node_modules/') && !item.path.startsWith('.git/'))
    .slice(0, 300)
    .map((item) => ({ path: item.path, size: item.size || 0 }));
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

  // Autonomous chat assistant: reads real repo files, diagnoses issue, answers in Bengali & prepares exact fixes.
  app.post('/api/admin/ai/chat', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        message?: unknown;
        history?: unknown;
        repo?: unknown;
        branch?: unknown;
      };
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
      if (!message) {
        res.status(400).json({ error: 'মেসেজ লিখুন।' });
        return;
      }

      const ai = getGeminiClient();
      const parsed = parseGitHubRepo(body.repo || process.env.GITHUB_REPO);
      const branch =
        typeof body.branch === 'string' && body.branch.trim()
          ? body.branch.trim()
          : (process.env.GITHUB_BRANCH || 'main').trim();
      const headers = githubHeaders(false);

      let codeFiles: string[] = [];
      let loadedFiles: Array<{ path: string; content: string }> = [];

      if (parsed && SAFE_BRANCH.test(branch) && headers) {
        try {
          const allFiles = await fetchRepoTree(parsed.owner, parsed.repo, branch, headers);
          codeFiles = allFiles
            .filter((f) => CODE_EXT.test(f.path) && f.size > 0 && f.size <= 110_000)
            .map((f) => f.path);

          // Step 1: Ask Gemini to pick up to 4 relevant files to inspect for this message
          const pickInteraction = await ai.interactions.create({
            model: 'gemini-helium',
            store: false,
            system_instruction:
              'Select up to 4 file paths from the repository list that are most relevant to diagnosing or fixing the user request. Prefer small focused files (e.g., render.yaml, package.json, Header.tsx, Footer.tsx, HomeView.tsx, server/aiEditorRoute.ts, src/lib/firebase.ts). Return valid JSON only with paths (string array, max 4).',
            input: `User request: ${message}\n\nAvailable files:\n${codeFiles.slice(0, 120).join('\n')}`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  paths: { type: 'array', items: { type: 'string' } },
                },
                required: ['paths'],
              },
            },
          });

          const picked = (JSON.parse(pickInteraction.output_text?.trim() || '{}') as { paths?: unknown[] }).paths || [];
          const validPaths = picked
            .filter((p): p is string => typeof p === 'string' && isSafeRepoPath(p) && codeFiles.includes(p))
            .slice(0, 4);

          const results = await Promise.all(
            validPaths.map((p) => fetchRepoFileText(parsed.owner, parsed.repo, branch, p, headers))
          );
          loadedFiles = results
            .filter((r): r is { path: string; sha: string; content: string } => Boolean(r))
            .map((r) => ({ path: r.path, content: r.content.slice(0, 35_000) }));
        } catch {
          // Proceed gracefully even if repo read fails
        }
      }

      const historyList = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .filter((h): h is { role: string; text: string } => Boolean(h && typeof h.role === 'string' && typeof h.text === 'string'))
            .map((h) => `${h.role === 'user' ? 'Admin' : 'Assistant'}: ${h.text.slice(0, 600)}`)
            .join('\n')
        : '';

      const filesContext =
        loadedFiles.length > 0
          ? loadedFiles.map((f) => `--- FILE: ${f.path} ---\n${f.content}`).join('\n\n')
          : '(No files loaded from GitHub.)';

      // Step 2: Diagnose, respond in clear Bengali, and generate exact ready-to-push file edits
      const solveInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a friendly, senior full-stack AI developer built into the admin dashboard of SHOPNEXA MERIDIAN STORE. Always reply in clear, natural Bengali (keeping code, paths, and commands in English). If the admin asks a question, answer it clearly with changes: []. If the admin reports a bug or asks to edit/add/fix something, inspect the provided real files and return exact, complete updated or new file contents inside changes (preserving all unrelated working code). Never hardcode secrets or API keys. Return valid JSON only with reply (helpful Bengali answer), commitMessage (short English commit message), and changes (array of { path, action: "update" | "create", reason, content }).',
        input:
          `Recent conversation:\n${historyList || '(none)'}\n\n` +
          `All repository code files:\n${codeFiles.slice(0, 120).join('\n') || '(unavailable)'}\n\n` +
          `Admin message: ${message}\n\n` +
          `Loaded real file contents:\n${filesContext}`,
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
                  properties: {
                    path: { type: 'string' },
                    action: { type: 'string', enum: ['update', 'create'] },
                    reason: { type: 'string' },
                    content: { type: 'string' },
                  },
                  required: ['path', 'action', 'reason', 'content'],
                },
              },
            },
            required: ['reply', 'commitMessage', 'changes'],
          },
        },
      });

      const parsedResp = JSON.parse(solveInteraction.output_text?.trim() || '{}') as {
        reply?: string;
        commitMessage?: string;
        changes?: Array<{ path?: string; action?: string; reason?: string; content?: string }>;
      };

      const safeChanges = Array.isArray(parsedResp.changes)
        ? parsedResp.changes
            .filter((c) => isSafeRepoPath(c.path) && typeof c.content === 'string' && c.content.length > 0)
            .slice(0, 5)
            .map((c) => ({
              path: String(c.path).trim(),
              action: c.action === 'create' ? ('create' as const) : ('update' as const),
              reason: String(c.reason || '').slice(0, 240),
              content: String(c.content),
            }))
        : [];

      res.json({
        reply: String(parsedResp.reply || 'আমি অনুরোধটি দেখেছি।').slice(0, 4000),
        commitMessage: String(parsedResp.commitMessage || 'Apply Gemini AI fix').slice(0, 180),
        inspectedFiles: loadedFiles.map((f) => f.path),
        changes: safeChanges,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI chat error';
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
      const files = await fetchRepoTree(parsed.owner, parsed.repo, branch, headers);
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
      const loaded = await fetchRepoFileText(parsed.owner, parsed.repo, branch, filePath, headers);
      if (!loaded) {
        res.status(404).json({ error: 'File not found or too large.' });
        return;
      }
      res.json(loaded);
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
        autoDeploy?: unknown;
        changes?: unknown;
      };
      const parsed = parseGitHubRepo(body.repo || process.env.GITHUB_REPO);
      const branch =
        typeof body.branch === 'string' && body.branch.trim()
          ? body.branch.trim()
          : (process.env.GITHUB_BRANCH || 'main').trim();
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 200) : '';
      if (!parsed || !SAFE_BRANCH.test(branch) || !message || !Array.isArray(body.changes) || body.changes.length === 0) {
        res.status(400).json({ error: 'Invalid repo, branch, commit message, or changes.' });
        return;
      }
      const changes: Array<{ path: string; content: string; action: 'update' | 'create' | 'delete' }> = [];
      for (const item of body.changes.slice(0, 12) as Array<{ path?: unknown; content?: unknown; action?: unknown }>) {
        if (!isSafeRepoPath(item.path)) {
          res.status(400).json({ error: 'Invalid file path in changes.' });
          return;
        }
        const action = item.action === 'delete' ? 'delete' : item.action === 'create' ? 'create' : 'update';
        const content = typeof item.content === 'string' ? item.content : '';
        changes.push({ path: item.path.trim(), content, action });
      }

      const base = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`;
      const jsonHeaders = { ...headers, 'Content-Type': 'application/json' };
      const refData = (await (await fetch(`${base}/git/ref/heads/${encodeURIComponent(branch)}`, { headers })).json()) as {
        object?: { sha?: string };
        message?: string;
      };
      if (!refData.object?.sha) {
        res.status(400).json({ error: refData.message || 'Branch ref not found.' });
        return;
      }
      const headCommitSha = refData.object.sha;
      const commitInfo = (await (await fetch(`${base}/git/commits/${headCommitSha}`, { headers })).json()) as {
        tree?: { sha?: string };
        message?: string;
      };
      if (!commitInfo.tree?.sha) {
        res.status(400).json({ error: commitInfo.message || 'Base tree not found.' });
        return;
      }
      const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string | null }> = [];
      for (const ch of changes) {
        if (ch.action === 'delete') {
          treeEntries.push({ path: ch.path, mode: '100644', type: 'blob', sha: null });
          continue;
        }
        const blobData = (await (
          await fetch(`${base}/git/blobs`, {
            method: 'POST',
            headers: jsonHeaders,
            body: JSON.stringify({ content: ch.content, encoding: 'utf-8' }),
          })
        ).json()) as { sha?: string; message?: string };
        if (!blobData.sha) {
          res.status(500).json({ error: blobData.message || `Failed uploading ${ch.path}` });
          return;
        }
        treeEntries.push({ path: ch.path, mode: '100644', type: 'blob', sha: blobData.sha });
      }
      const treeData = (await (
        await fetch(`${base}/git/trees`, {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify({ base_tree: commitInfo.tree.sha, tree: treeEntries }),
        })
      ).json()) as { sha?: string; message?: string };
      if (!treeData.sha) {
        res.status(500).json({ error: treeData.message || 'Failed creating tree.' });
        return;
      }
      const newCommit = (await (
        await fetch(`${base}/git/commits`, {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify({ message, tree: treeData.sha, parents: [headCommitSha] }),
        })
      ).json()) as { sha?: string; html_url?: string; message?: string };
      if (!newCommit.sha) {
        res.status(500).json({ error: newCommit.message || 'Failed creating commit.' });
        return;
      }
      const patchRes = await fetch(`${base}/git/refs/heads/${encodeURIComponent(branch)}`, {
        method: 'PATCH',
        headers: jsonHeaders,
        body: JSON.stringify({ sha: newCommit.sha, force: false }),
      });
      if (!patchRes.ok) {
        res.status(patchRes.status).json({ error: 'Failed updating branch ref.' });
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
        commitSha: newCommit.sha,
        commitUrl: newCommit.html_url || `https://github.com/${parsed.owner}/${parsed.repo}/commit/${newCommit.sha}`,
        pushedCount: changes.length,
        deployTriggered,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Batch push failed.' });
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
