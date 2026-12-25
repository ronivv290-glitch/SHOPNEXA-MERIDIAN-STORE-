import type { Express, NextFunction, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

const AI_EDITOR_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;
const MAX_VISION_IMAGES_PER_REQUEST = 10;
const MAX_INSPECTED_FILES = 6;
const MAX_FILE_CHARS_FOR_PROMPT = 32_000;

const BLOCKED_PATH_PATTERNS = [
  /^\.env/i,
  /\/\.env/i,
  /^\.git(\/|$)/i,
  /^node_modules(\/|$)/i,
  /^dist(\/|$)/i,
  /^data(\/|$)/i,
  /^uploads(\/|$)/i,
  /\.db($|-)/i,
  /firebase-applet-config\.json$/i,
];

const PLACEHOLDER_PATTERNS = [
  /\/\/\s*\.\.\.\s*(existing|rest of|remaining|unchanged|same|other)\s+code/i,
  /\/\*\s*\.\.\.\s*(existing|rest of|remaining|unchanged|same|other)/i,
  /<!--\s*\.\.\.\s*(existing|rest of|remaining|unchanged)/i,
];

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json', '.html', '.yaml', '.yml', '.md']);

function normalizeRepo(raw: unknown): string {
  const value = String(raw || process.env.GITHUB_REPO || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) ? value : '';
}

function normalizeBranch(raw: unknown): string {
  const value = String(raw || process.env.GITHUB_BRANCH || 'main').trim();
  return /^[A-Za-z0-9._\-/]+$/.test(value) ? value : 'main';
}

function normalizeSafeFilePath(raw: unknown): string | null {
  const p = String(raw || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!p || p.includes('..') || p.includes('\0') || p.length > 260) return null;
  for (const rx of BLOCKED_PATH_PATTERNS) {
    if (rx.test(p)) return null;
  }
  return p;
}

function getFileExt(filePath: string): string {
  const idx = filePath.lastIndexOf('.');
  return idx >= 0 ? filePath.slice(idx).toLowerCase() : '';
}

function checkBalancedDelimiters(code: string): { ok: boolean; error?: string } {
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
  const closers: Record<string, string> = { '}': '{', ')': '(', ']': '[' };

  let line = 1;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '\n') {
      line += 1;
      inLineComment = false;
      escaped = false;
      continue;
    }

    if (inLineComment) continue;
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (inSingle || inDouble || inTemplate) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (pairs[ch]) {
      stack.push({ ch, line });
    } else if (closers[ch]) {
      const top = stack.pop();
      if (!top || top.ch !== closers[ch]) {
        return { ok: false, error: `Mismatched '${ch}' near line ${line}.` };
      }
    }
  }

  if (inBlockComment) return { ok: false, error: 'Unclosed block comment (/* ... */).' };
  if (stack.length > 0) {
    const last = stack[stack.length - 1];
    return { ok: false, error: `Unclosed '${last.ch}' opened at line ${last.line}.` };
  }
  return { ok: true };
}

function extractNamedExports(code: string): string[] {
  const names = new Set<string>();
  const rx = /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(code)) !== null) {
    names.add(m[1]);
  }
  return Array.from(names);
}

export interface CodeValidationResult {
  safe: boolean;
  warnings: string[];
  errors: string[];
}

function validateProposedFileChange(
  rawPath: string,
  newContent: string,
  originalContent?: string,
  action: 'update' | 'create' = 'update'
): CodeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const safePath = normalizeSafeFilePath(rawPath);
  if (!safePath) {
    return { safe: false, warnings, errors: [`Blocked or unsafe file path: ${rawPath}`] };
  }

  if (typeof newContent !== 'string' || newContent.trim().length === 0) {
    return { safe: false, warnings, errors: [`File content is empty for ${safePath}.`] };
  }

  for (const rx of PLACEHOLDER_PATTERNS) {
    if (rx.test(newContent)) {
      errors.push(`Placeholder comment detected in ${safePath} (full file required so no code is lost).`);
      break;
    }
  }

  const ext = getFileExt(safePath);

  if (ext === '.json') {
    try {
      JSON.parse(newContent);
    } catch (e) {
      errors.push(`Invalid JSON in ${safePath}: ${e instanceof Error ? e.message : 'parse error'}`);
    }
  }

  if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css'].includes(ext)) {
    const balance = checkBalancedDelimiters(newContent);
    if (!balance.ok) {
      errors.push(`Syntax safety check failed in ${safePath}: ${balance.error}`);
    }
  }

  if (action === 'update' && typeof originalContent === 'string' && originalContent.length > 0) {
    if (originalContent.length >= 400 && newContent.length < originalContent.length * 0.45) {
      errors.push(
        `Possible accidental truncation in ${safePath} (original ${originalContent.length} chars → proposed ${newContent.length} chars).`
      );
    } else if (originalContent.length >= 600 && newContent.length < originalContent.length * 0.72) {
      warnings.push(
        `File size dropped noticeably in ${safePath} (${originalContent.length} → ${newContent.length} chars). Please review carefully.`
      );
    }

    if (['.ts', '.tsx', '.js', '.jsx'].includes(ext)) {
      const oldExports = extractNamedExports(originalContent);
      const newExports = new Set(extractNamedExports(newContent));
      const dropped = oldExports.filter((name) => !newExports.has(name));
      if (dropped.length > 0) {
        warnings.push(`Removed export(s) in ${safePath}: ${dropped.join(', ')}`);
      }
    }
  }

  return { safe: errors.length === 0, warnings, errors };
}

function getGithubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
    'User-Agent': 'SHOPNEXA-AI-Editor/1.0',
  };
}

async function fetchGithubJson<T = any>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { ...getGithubHeaders(token), ...(init?.headers || {}) },
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }
  if (!res.ok) {
    const errMsg = json?.message || `GitHub API error (${res.status})`;
    throw new Error(errMsg);
  }
  return json as T;
}

async function fetchRepoTree(repo: string, branch: string, token: string): Promise<Array<{ path: string; size: number }>> {
  const data = await fetchGithubJson<{ tree?: Array<{ path: string; type: string; size?: number }> }>(
    `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    token
  );
  const items = Array.isArray(data.tree) ? data.tree : [];
  return items
    .filter((entry) => entry.type === 'blob' && Boolean(normalizeSafeFilePath(entry.path)))
    .map((entry) => ({ path: entry.path, size: Number(entry.size || 0) }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

async function fetchRepoFile(
  repo: string,
  branch: string,
  filePath: string,
  token: string
): Promise<{ path: string; sha: string; content: string }> {
  const safePath = normalizeSafeFilePath(filePath);
  if (!safePath) throw new Error(`Invalid file path: ${filePath}`);
  const encodedPath = safePath.split('/').map(encodeURIComponent).join('/');
  const data = await fetchGithubJson<{ path: string; sha: string; content?: string; encoding?: string }>(
    `https://api.github.com/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    token
  );
  const decoded =
    data.encoding === 'base64' && typeof data.content === 'string'
      ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8')
      : String(data.content || '');
  return { path: data.path || safePath, sha: data.sha || '', content: decoded };
}

function selectRelevantFiles(
  message: string,
  tree: Array<{ path: string; size: number }>
): string[] {
  const q = message.toLowerCase();
  const candidates = tree.filter((f) => CODE_EXTENSIONS.has(getFileExt(f.path)) && f.size > 0 && f.size < 160_000);
  const scored: Array<{ path: string; score: number }> = [];

  for (const f of candidates) {
    const p = f.path.toLowerCase();
    let score = 0;

    if (q.includes(p) || q.includes(p.split('/').pop() || '')) score += 100;
    if (/header|nav|menu|logo|search/.test(q) && /header|bottomnav|logo|wordmark/.test(p)) score += 30;
    if (/footer|নিচে|লগইন|login|copyright/.test(q) && /footer/.test(p)) score += 30;
    if (/home|banner|hero|হোম|ব্যানার|ডিজাইন/.test(q) && /homeview|herostory|welcomepromo|index\.css/.test(p)) score += 28;
    if (/product|upload|পণ্য|আপলোড|দাম|price/.test(q) && /productupload|productai|productdetail|productcard|productmanager/.test(p)) score += 28;
    if (/checkout|order|payment|বিকাশ|নগদ|অর্ডার|পেমেন্ট/.test(q) && /checkout|ordertracking|payments/.test(p)) score += 28;
    if (/admin|dashboard|setting|অ্যাডমিন|সেটিং|ai|gemini/.test(q) && /adminai|admindashboard|aieditorroute/.test(p)) score += 28;
    if (/render|build|deploy|package|yarn|npm|typescript|error|এরর|সমস্যা/.test(q) && /^(package\.json|render\.yaml|vite\.config\.ts|tsconfig\.json|server\.ts)$/.test(p)) score += 32;
    if (/style|color|font|css|mobile|মোবাইল|রং/.test(q) && /index\.css|app\.tsx/.test(p)) score += 24;
    if (/translate|bangla|language|অনুবাদ|বাংলা/.test(q) && /i18n|translate/.test(p)) score += 26;
    if (/app\.tsx|route/.test(q) && /app\.tsx|storecontext/.test(p)) score += 26;

    if (score > 0) scored.push({ path: f.path, score });
  }

  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, MAX_INSPECTED_FILES).map((s) => s.path);
  if (picked.length === 0) {
    const defaults = ['src/App.tsx', 'src/components/HomeView.tsx', 'package.json', 'render.yaml'];
    for (const d of defaults) {
      if (candidates.some((c) => c.path === d)) picked.push(d);
    }
  }
  return picked.slice(0, MAX_INSPECTED_FILES);
}

function parseDataUrl(raw: string): { mimeType: string; data: string } | null {
  const m = String(raw || '').trim().match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const data = m[2].replace(/\s+/g, '');
  if (!data || data.length > 10 * 1024 * 1024) return null;
  return { mimeType, data };
}

async function generateWithFallback(
  ai: GoogleGenAI,
  buildParams: (model: string) => Parameters<typeof ai.models.generateContent>[0]
) {
  let lastErr: unknown = null;
  for (const model of AI_EDITOR_MODELS) {
    try {
      const response = await ai.models.generateContent(buildParams(model));
      const text = (response.text || '').trim();
      if (text) return response;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  throw new Error('Gemini returned an empty response.');
}

async function commitBatchToGithub(
  repo: string,
  branch: string,
  message: string,
  changes: Array<{ path: string; content: string }>,
  token: string
): Promise<{ commitSha: string; commitUrl: string }> {
  const refData = await fetchGithubJson<{ object: { sha: string } }>(
    `https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    token
  );
  const headSha = refData.object.sha;

  const commitData = await fetchGithubJson<{ tree: { sha: string } }>(
    `https://api.github.com/repos/${repo}/git/commits/${headSha}`,
    token
  );
  const baseTreeSha = commitData.tree.sha;

  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
  for (const ch of changes) {
    const blob = await fetchGithubJson<{ sha: string }>(
      `https://api.github.com/repos/${repo}/git/blobs`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ content: ch.content, encoding: 'utf-8' }),
      }
    );
    treeEntries.push({
      path: ch.path,
      mode: '100644',
      type: 'blob',
      sha: blob.sha,
    });
  }

  const newTree = await fetchGithubJson<{ sha: string }>(
    `https://api.github.com/repos/${repo}/git/trees`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
    }
  );

  const newCommit = await fetchGithubJson<{ sha: string; html_url: string }>(
    `https://api.github.com/repos/${repo}/git/commits`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        message: message || 'Apply safe AI edit',
        tree: newTree.sha,
        parents: [headSha],
      }),
    }
  );

  await fetchGithubJson(
    `https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ sha: newCommit.sha, force: false }),
    }
  );

  return {
    commitSha: newCommit.sha,
    commitUrl: newCommit.html_url || `https://github.com/${repo}/commit/${newCommit.sha}`,
  };
}

export async function handleAiEditor(req: Request, res: Response) {
  try {
    const { prompt, currentContent } = req.body || {};
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `You are an expert full-stack AI website editor for SHOPNEXA MERIDIAN STORE. Modify ONLY what is requested without removing or breaking any existing code. Output the complete updated content. Prompt: ${prompt}. Current Content: ${currentContent}`,
            },
          ],
        },
      ],
    }));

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
  // Status check for Admin AI Editor Panel
  app.get('/api/admin/github/status', requireAdminMiddleware, (_req: Request, res: Response) => {
    const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const githubConfigured = Boolean((process.env.GITHUB_TOKEN || '').trim());
    const databaseConfigured = Boolean(
      (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim()
    );
    res.json({
      geminiConfigured,
      githubConfigured,
      databaseConfigured,
      firebaseConfigured: true,
      defaultRepo: normalizeRepo(process.env.GITHUB_REPO || ''),
      defaultBranch: normalizeBranch(process.env.GITHUB_BRANCH || 'main'),
      activeModels: AI_EDITOR_MODELS,
    });
  });

  // List safe repository files from GitHub
  app.get('/api/admin/github/files', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const repo = normalizeRepo(req.query.repo);
      const branch = normalizeBranch(req.query.branch);
      if (!token) return res.status(400).json({ error: 'GITHUB_TOKEN is missing in Render Environment Variables.' });
      if (!repo) return res.status(400).json({ error: 'GITHUB_REPO (owner/repo) is missing or invalid.' });

      const files = await fetchRepoTree(repo, branch, token);
      return res.json({ repo, branch, files });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load repository files.' });
    }
  });

  // Read single file content + SHA from GitHub
  app.get('/api/admin/github/file', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const repo = normalizeRepo(req.query.repo);
      const branch = normalizeBranch(req.query.branch);
      const filePath = String(req.query.path || '');
      if (!token) return res.status(400).json({ error: 'GITHUB_TOKEN is missing.' });
      if (!repo) return res.status(400).json({ error: 'GITHUB_REPO is missing or invalid.' });

      const file = await fetchRepoFile(repo, branch, filePath, token);
      return res.json(file);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to read file.' });
    }
  });

  // Safe single-file AI edit with delimiter, placeholder, truncation & export validation
  app.post('/api/admin/ai/edit-file', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY is missing in environment variables.' });

      const filePath = normalizeSafeFilePath(req.body?.filePath);
      const originalContent = String(req.body?.content ?? '');
      const instruction = String(req.body?.instruction ?? '').trim();

      if (!filePath) return res.status(400).json({ error: 'Unsafe or missing filePath.' });
      if (!instruction) return res.status(400).json({ error: 'Instruction is required.' });

      const systemPrompt = [
        'You are a senior, ultra-careful full-stack TypeScript/React engineer editing SHOPNEXA MERIDIAN STORE.',
        'STRICT NON-DESTRUCTIVE RULES:',
        '1. Make ONLY the minimal surgical changes requested by the admin.',
        '2. ALWAYS return the COMPLETE updated file content from line 1 to the final line.',
        '3. NEVER use placeholder comments like "// ... existing code" or "/* rest unchanged */".',
        '4. NEVER remove existing imports, exports, props, routes, types, error handlers, or unrelated features.',
        '5. Verify all braces {}, parentheses (), brackets [], JSX tags, and JSON syntax are strictly balanced and valid.',
        '6. Preserve Tailwind CSS v4 classes and TypeScript compatibility.',
      ].join('\n');

      const ai = new GoogleGenAI({ apiKey });
      let retryNote = '';
      let finalContent = '';
      let finalSummary = 'Updated safely.';
      let finalValidation: CodeValidationResult = { safe: false, warnings: [], errors: [] };

      for (let attempt = 0; attempt < 2; attempt++) {
        const prompt =
          `FILE PATH: ${filePath}\n\n` +
          `ADMIN INSTRUCTION:\n${instruction}\n\n` +
          (retryNote ? `PREVIOUS ATTEMPT FAILED SAFETY CHECK — FIX THIS:\n${retryNote}\n\n` : '') +
          `CURRENT COMPLETE FILE CONTENT:\n\`\`\`\n${originalContent}\n\`\`\``;

        const response = await generateWithFallback(ai, (model) => ({
          model,
          contents: prompt,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                updatedContent: { type: Type.STRING },
              },
              required: ['summary', 'updatedContent'],
            },
            maxOutputTokens: 16384,
          },
        }));

        const parsed = JSON.parse((response.text || '{}').trim()) as { summary?: string; updatedContent?: string };
        const candidate = String(parsed.updatedContent ?? '');
        const check = validateProposedFileChange(filePath, candidate, originalContent, 'update');
        finalContent = candidate;
        finalSummary = String(parsed.summary || 'File updated safely.');
        finalValidation = check;
        if (check.safe) break;
        retryNote = check.errors.join('\n');
      }

      if (!finalValidation.safe) {
        return res.status(422).json({
          error: `Safety check blocked this edit so your code stays intact: ${finalValidation.errors.join(' ')}`,
          validation: finalValidation,
        });
      }

      return res.json({
        summary: finalSummary,
        updatedContent: finalContent,
        validation: finalValidation,
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'AI edit failed.' });
    }
  });

  // Strong multi-photo Gemini AI Support Chat with live GitHub file inspection + strict safety validation
  app.post('/api/admin/ai/chat', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY is missing in environment variables.' });

      const message = String(req.body?.message || '').trim();
      const rawImages: string[] = [];
      if (Array.isArray(req.body?.images)) {
        for (const img of req.body.images) {
          if (typeof img === 'string' && img.trim()) rawImages.push(img.trim());
        }
      } else if (typeof req.body?.image === 'string' && req.body.image.trim()) {
        rawImages.push(req.body.image.trim());
      }

      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const repo = normalizeRepo(req.body?.repo);
      const branch = normalizeBranch(req.body?.branch);

      let inspectedFiles: string[] = [];
      const originalsMap = new Map<string, string>();
      let fileContextBlock = '';
      let treeSummary = '';

      if (token && repo) {
        try {
          const tree = await fetchRepoTree(repo, branch, token);
          treeSummary = tree.slice(0, 120).map((f) => f.path).join('\n');
          inspectedFiles = selectRelevantFiles(message, tree);
          const loadedChunks: string[] = [];
          for (const p of inspectedFiles) {
            try {
              const file = await fetchRepoFile(repo, branch, p, token);
              if (file.content.length <= MAX_FILE_CHARS_FOR_PROMPT) {
                originalsMap.set(file.path, file.content);
                loadedChunks.push(`=== FILE: ${file.path} ===\n${file.content}\n=== END FILE ===`);
              } else {
                loadedChunks.push(`=== FILE: ${file.path} (skipped: too large ${file.content.length} chars) ===`);
              }
            } catch {
              // skip unreadable file
            }
          }
          fileContextBlock = loadedChunks.join('\n\n');
        } catch (ghErr) {
          fileContextBlock = `(Could not load GitHub files: ${ghErr instanceof Error ? ghErr.message : 'error'})`;
        }
      }

      const parts: Array<Record<string, any>> = [];
      let attachedVisionCount = 0;
      for (const rawImg of rawImages.slice(0, MAX_VISION_IMAGES_PER_REQUEST)) {
        const parsedImg = parseDataUrl(rawImg);
        if (parsedImg) {
          parts.push({ inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } });
          attachedVisionCount += 1;
        }
      }

      const historyText = history
        .map((m: any) => `${m?.role === 'user' ? 'ADMIN' : 'ASSISTANT'}: ${String(m?.text || '').slice(0, 600)}`)
        .join('\n');

      const promptText = [
        historyText ? `RECENT CHAT:\n${historyText}` : '',
        rawImages.length > attachedVisionCount
          ? `Note: Admin attached ${rawImages.length} total photos; first ${attachedVisionCount} are included visually.`
          : '',
        treeSummary ? `REPO FILES (${repo}@${branch}):\n${treeSummary}` : '',
        fileContextBlock ? `INSPECTED FILE CONTENTS:\n${fileContextBlock}` : '',
        `ADMIN MESSAGE:\n${message || 'Review the attached screenshot(s) and suggest safe exact fixes.'}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      parts.push({ text: promptText });

      const systemInstruction = [
        'You are the senior built-in Gemini AI Developer for SHOPNEXA MERIDIAN STORE.',
        'Reply clearly in Bengali (Bangla) unless the admin writes only in English.',
        'STRICT SAFETY RULES WHEN PROPOSING FILE CHANGES:',
        '1. ONLY propose changes to files you actually saw in INSPECTED FILE CONTENTS (or clearly new files if requested).',
        '2. ALWAYS output the COMPLETE file content from line 1 to the end. NEVER use placeholder comments like "// ... existing code".',
        '3. NEVER break imports, exports, TypeScript types, routes, or remove unrelated existing code.',
        '4. Double-check balanced {}, (), [], JSX tags, and valid JSON syntax before outputting.',
        '5. If no file edit is needed (just answering a question), return an empty changes array.',
      ].join('\n');

      const ai = new GoogleGenAI({ apiKey });
      const response = await generateWithFallback(ai, (model) => ({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              commitMessage: { type: Type.STRING },
              changes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: { type: Type.STRING },
                    action: { type: Type.STRING, enum: ['update', 'create'] },
                    reason: { type: Type.STRING },
                    content: { type: Type.STRING },
                  },
                  required: ['path', 'action', 'reason', 'content'],
                },
              },
            },
            required: ['reply', 'commitMessage', 'changes'],
          },
          maxOutputTokens: 16384,
        },
      }));

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        reply?: string;
        commitMessage?: string;
        changes?: Array<{ path: string; action: 'update' | 'create'; reason: string; content: string }>;
      };

      const rawChanges = Array.isArray(parsed.changes) ? parsed.changes : [];
      const safeChanges: Array<{
        path: string;
        action: 'update' | 'create';
        reason: string;
        content: string;
        warnings: string[];
      }> = [];
      const blockedNotes: string[] = [];

      for (const ch of rawChanges) {
        const cleanPath = normalizeSafeFilePath(ch.path);
        const action: 'update' | 'create' = ch.action === 'create' ? 'create' : 'update';
        if (!cleanPath) {
          blockedNotes.push(`Unsafe path skipped: ${ch.path}`);
          continue;
        }
        const orig = originalsMap.get(cleanPath);
        if (action === 'update' && !orig) {
          blockedNotes.push(`Skipped ${cleanPath} (full original file was not inspected, preventing accidental overwrite).`);
          continue;
        }
        const check = validateProposedFileChange(cleanPath, String(ch.content || ''), orig, action);
        if (!check.safe) {
          blockedNotes.push(`Blocked unsafe edit for ${cleanPath}: ${check.errors.join(' ')}`);
          continue;
        }
        safeChanges.push({
          path: cleanPath,
          action,
          reason: String(ch.reason || '').slice(0, 300),
          content: String(ch.content || ''),
          warnings: check.warnings,
        });
      }

      const replyText = [
        String(parsed.reply || 'সম্পন্ন হয়েছে।'),
        blockedNotes.length > 0 ? `\n\n⚠️ কোড সুরক্ষার জন্য বাদ দেওয়া হয়েছে:\n- ${blockedNotes.join('\n- ')}` : '',
      ]
        .filter(Boolean)
        .join('');

      return res.json({
        reply: replyText,
        inspectedFiles: Array.from(originalsMap.keys()),
        commitMessage: String(parsed.commitMessage || 'Apply safe Gemini AI update').slice(0, 140),
        changes: safeChanges,
        blockedChanges: blockedNotes,
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'AI chat failed.' });
    }
  });

  // Safe single-file push to GitHub (triggers Render Auto-Deploy once cleanly)
  app.post('/api/admin/github/push', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const repo = normalizeRepo(req.body?.repo);
      const branch = normalizeBranch(req.body?.branch);
      const filePath = normalizeSafeFilePath(req.body?.path);
      const newContent = String(req.body?.content ?? '');
      const message = String(req.body?.message || `Update ${filePath}`).trim();

      if (!token) return res.status(400).json({ error: 'GITHUB_TOKEN is missing.' });
      if (!repo) return res.status(400).json({ error: 'GITHUB_REPO is missing or invalid.' });
      if (!filePath) return res.status(400).json({ error: 'Unsafe or invalid file path.' });

      let originalContent: string | undefined;
      let existingSha: string | undefined = req.body?.sha ? String(req.body.sha) : undefined;
      try {
        const existing = await fetchRepoFile(repo, branch, filePath, token);
        originalContent = existing.content;
        existingSha = existing.sha || existingSha;
      } catch {
        // file may be new
      }

      const check = validateProposedFileChange(
        filePath,
        newContent,
        originalContent,
        originalContent ? 'update' : 'create'
      );
      if (!check.safe) {
        return res.status(422).json({
          error: `Push blocked by safety check: ${check.errors.join(' ')}`,
          validation: check,
        });
      }

      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const result = await fetchGithubJson<{ content?: { sha?: string }; commit?: { html_url?: string } }>(
        `https://api.github.com/repos/${repo}/contents/${encodedPath}`,
        token,
        {
          method: 'PUT',
          body: JSON.stringify({
            message,
            branch,
            content: Buffer.from(newContent, 'utf8').toString('base64'),
            ...(existingSha ? { sha: existingSha } : {}),
          }),
        }
      );

      return res.json({
        ok: true,
        newSha: result.content?.sha || '',
        commitUrl: result.commit?.html_url || `https://github.com/${repo}/commits/${encodeURIComponent(branch)}`,
        validation: check,
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub push failed.' });
    }
  });

  // Atomic multi-file push to GitHub (validates every file first; single commit → clean auto-deploy!)
  app.post('/api/admin/github/push-batch', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const repo = normalizeRepo(req.body?.repo);
      const branch = normalizeBranch(req.body?.branch);
      const message = String(req.body?.message || 'Apply safe Gemini AI updates').trim();
      const rawChanges = Array.isArray(req.body?.changes) ? req.body.changes : [];

      if (!token) return res.status(400).json({ error: 'GITHUB_TOKEN is missing.' });
      if (!repo) return res.status(400).json({ error: 'GITHUB_REPO is missing or invalid.' });
      if (rawChanges.length === 0) return res.status(400).json({ error: 'No changes provided.' });

      const validated: Array<{ path: string; content: string }> = [];
      const validationErrors: string[] = [];

      for (const ch of rawChanges) {
        const cleanPath = normalizeSafeFilePath(ch?.path);
        const content = String(ch?.content ?? '');
        const action: 'update' | 'create' = ch?.action === 'create' ? 'create' : 'update';
        if (!cleanPath) {
          validationErrors.push(`Blocked unsafe path: ${ch?.path}`);
          continue;
        }
        let originalContent: string | undefined;
        if (action === 'update') {
          try {
            const existing = await fetchRepoFile(repo, branch, cleanPath, token);
            originalContent = existing.content;
          } catch {
            // allow if file is actually new
          }
        }
        const check = validateProposedFileChange(cleanPath, content, originalContent, action);
        if (!check.safe) {
          validationErrors.push(...check.errors);
          continue;
        }
        validated.push({ path: cleanPath, content });
      }

      if (validationErrors.length > 0) {
        return res.status(422).json({
          error: `Batch push blocked by safety check: ${validationErrors.join(' ')}`,
          errors: validationErrors,
        });
      }

      const commit = await commitBatchToGithub(repo, branch, message, validated, token);
      return res.json({
        ok: true,
        pushedCount: validated.length,
        commitSha: commit.commitSha,
        commitUrl: commit.commitUrl,
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub batch push failed.' });
    }
  });

  // Preserve existing /api/ai-editor endpoint
  app.post('/api/ai-editor', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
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
      const response = await generateWithFallback(ai, (model) => ({
        model,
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
      }));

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
