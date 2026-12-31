import type { Express, NextFunction, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { extractJsonObject, generateWithFreeBackupProviders, getFreeAiProviderStatus } from './freeAiFallback.ts';

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

const AI_EDITOR_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
const MAX_VISION_IMAGES_PER_REQUEST = 16;
const MAX_INSPECTED_FILES = 14;
const MAX_FILE_CHARS_FOR_PROMPT = 400_000;
const MAX_BACKUP_PROMPT_CHARS = 32_000;
const MAX_DIFF_PREVIEW_LINES = 140;

// In-memory cooldown tracker so a quota-exhausted model (HTTP 429) is skipped cleanly
// instead of repeatedly burning failed requests.
const MODEL_COOLDOWN_UNTIL = new Map<string, number>();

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
  /^server\/security\.ts$/i,
  /^package-lock\.json$/i,
  /^google[a-z0-9]+\.html$/i,
];

const PLACEHOLDER_PATTERNS = [
  /\/\/\s*\.\.\.\s*(existing|rest of|remaining|unchanged|same|other)\s+code/i,
  /\/\*\s*\.\.\.\s*(existing|rest of|remaining|unchanged|same|other)/i,
  /<!--\s*\.\.\.\s*(existing|rest of|remaining|unchanged)/i,
];

const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.css',
  '.json',
  '.html',
  '.yaml',
  '.yml',
  '.md',
  '.svg',
]);

const TS_CHECK_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

let cachedTsModule: typeof import('typescript') | null | undefined;
async function getTypeScriptModule(): Promise<typeof import('typescript') | null> {
  if (cachedTsModule !== undefined) return cachedTsModule;
  try {
    const mod = await import('typescript');
    cachedTsModule = (mod as any).default || mod;
  } catch {
    cachedTsModule = null;
  }
  return cachedTsModule ?? null;
}

const DEFAULT_GITHUB_REPO = 'ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-';

function isActionableUpdateRequest(message: string, attachedVisionCount: number): boolean {
  if (attachedVisionCount > 0) return true;
  const text = String(message || '').trim().toLowerCase();
  if (!text) return false;
  if (/^(hi|hello|hey|assalamu|salam|হাই|হ্যালো|সালাম|আসসালামু)(\s|[!?।])*$/i.test(text)) {
    return false;
  }
  return /(করো|কর|করে|দাও|দিন|বদলাও|পরিবর্তন|যোগ|বসাও|ঠিক|সমাধান|আপডেট|হটাও|সরাও|বানাও|বানিয়ে|সেট|ডিজাইন|রং|কালার|বাটন|লোগো|ফিক্স|পুশ|মোচো|মুছে|লিখে|চালু|বন্ধ|রাখো|চাই|লাগবে|সমস্যা|ভুল|বিকাশ|নগদ|পেমেন্ট|চেকআউট|টাইমার|সেশন|লগইন|ক্যাটাগরি|সিলেক্ট|ড্রপডাউন|আপলোড|আপলোডিং|পাবলিশ|ফর্ম|ব্যাগ|লক|খুলে|খোলো|শক্ত|হলুদ|সাদা|নীল|গাঢ়|গাঢ়|হালকা|অ্যাকাউন্ট|রেজিস্টার|দেখা|শো|এডিট|সাপোর্ট|হচ্ছে\s*না|হয়\s*না|পাচ্ছি\s*না|যাচ্ছে\s*না|যায়\s*না|পারছি\s*না|কাজ\s*করছে\s*না|নতুন|update|fix|add|change|set|create|remove|delete|edit|style|make|push|patch|build|improve|design|category|categories|select|dropdown|upload|uploading|publish|form|bag|lock|unlock|account|register|dark|darker|light|yellow|white|blue|show|hide|broken|empty|not\s+working|cant|cannot|error|bug|issue|kore|koro|kor|dao|daw|din|thik|somadhan|banao|bosao|badlao|lagao|poriborton|jog|button|color|logo|bikash|bkash|nagad|payment|pement|trx|checkout|timer|session|season|login|header|footer|home|mobile|font|size|banner|price|dam|photo|image|text|somossa|vul|thakbe|korbe|hobe|lagbe|chai|paltai|bosa|rakh|bondho|chalu|kaj\s*korche\s*na|hocche\s*na|jacche\s*na|parchi\s*na|khule|kholo|holud|sada|garo|halka)/i.test(
    text
  );
}

function normalizeRepo(raw: unknown): string {
  const value = String(raw || process.env.GITHUB_REPO || DEFAULT_GITHUB_REPO)
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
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

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n');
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

async function checkTypeScriptSyntax(
  filePath: string,
  code: string
): Promise<{ ok: boolean; error?: string; checkedWithAst: boolean }> {
  const ext = getFileExt(filePath);
  if (!TS_CHECK_EXTENSIONS.has(ext)) return { ok: true, checkedWithAst: false };

  const ts = await getTypeScriptModule();
  if (!ts) {
    const bal = checkBalancedDelimiters(code);
    return { ...bal, checkedWithAst: false };
  }

  const isJsx = ext === '.tsx' || ext === '.jsx';
  const result = ts.transpileModule(code, {
    fileName: filePath,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: isJsx ? ts.JsxEmit.Preserve : ts.JsxEmit.None,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      allowJs: true,
    },
  });

  const syntaxErrors = (result.diagnostics || []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );

  if (syntaxErrors.length > 0) {
    const first = syntaxErrors[0];
    const msg = ts.flattenDiagnosticMessageText(first.messageText, ' ');
    let lineInfo = '';
    if (first.file && typeof first.start === 'number') {
      const { line } = first.file.getLineAndCharacterOfPosition(first.start);
      lineInfo = ` (line ${line + 1})`;
    }
    return {
      ok: false,
      checkedWithAst: true,
      error: `${msg}${lineInfo}`,
    };
  }

  return { ok: true, checkedWithAst: true };
}

function extractNamedExports(code: string): string[] {
  const names = new Set<string>();
  const rx =
    /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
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
  astChecked?: boolean;
}

async function validateProposedFileChange(
  rawPath: string,
  newContent: string,
  originalContent?: string,
  action: 'update' | 'create' = 'update'
): Promise<CodeValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  let astChecked = false;

  const safePath = normalizeSafeFilePath(rawPath);
  if (!safePath) {
    return { safe: false, warnings, errors: [`Blocked or unsafe file path: ${rawPath}`] };
  }

  if (typeof newContent !== 'string' || newContent.trim().length === 0) {
    return { safe: false, warnings, errors: [`File content is empty for ${safePath}.`] };
  }

  for (const rx of PLACEHOLDER_PATTERNS) {
    if (rx.test(newContent)) {
      errors.push(`Placeholder comment detected in ${safePath} (full valid code required so nothing is lost).`);
      break;
    }
  }

  const ext = getFileExt(safePath);

  if (ext === '.json') {
    try {
      const parsedJson = JSON.parse(newContent) as Record<string, any>;
      if (safePath.toLowerCase() === 'package.json') {
        if (!parsedJson?.scripts?.build || !parsedJson?.scripts?.start) {
          errors.push('package.json safety lock: "scripts.build" and "scripts.start" must never be removed.');
        }
        const deps = { ...(parsedJson?.dependencies || {}), ...(parsedJson?.devDependencies || {}) };
        if (!deps.react || !deps.express || !deps.vite) {
          errors.push('package.json safety lock: core dependencies (react, express, vite) must never be removed.');
        }
      }
    } catch (e) {
      errors.push(`Invalid JSON in ${safePath}: ${e instanceof Error ? e.message : 'parse error'}`);
    }
  }

  if (safePath.toLowerCase() === 'render.yaml') {
    if (!/\bservices\s*:/i.test(newContent) || !/\bbuildCommand\s*:/i.test(newContent)) {
      errors.push('render.yaml safety check: "services:" and "buildCommand:" must stay intact so Render deploy never breaks.');
    }
  }

  if (safePath.toLowerCase() === 'firestore.rules') {
    if (!/\brules_version\b/i.test(newContent) || !/\bservice\s+cloud\.firestore\b/i.test(newContent)) {
      errors.push('firestore.rules safety check: "rules_version" and "service cloud.firestore" must stay intact.');
    }
  }

  if (TS_CHECK_EXTENSIONS.has(ext)) {
    const syntax = await checkTypeScriptSyntax(safePath, newContent);
    astChecked = syntax.checkedWithAst;
    if (!syntax.ok) {
      errors.push(`Syntax safety check failed in ${safePath}: ${syntax.error}`);
    }
  } else if (ext === '.css') {
    const balance = checkBalancedDelimiters(newContent);
    if (!balance.ok) {
      errors.push(`CSS syntax check failed in ${safePath}: ${balance.error}`);
    }
  }

  if (action === 'update' && typeof originalContent === 'string' && originalContent.length > 0) {
    if (originalContent.length >= 800 && newContent.length < originalContent.length * 0.30) {
      errors.push(
        `Safety lock blocked accidental wipe in ${safePath} (original ${originalContent.length} chars → proposed ${newContent.length} chars). Keep existing unrelated code intact.`
      );
    } else if (originalContent.length >= 600 && newContent.length < originalContent.length * 0.80) {
      warnings.push(
        `File size decreased noticeably (${originalContent.length} → ${newContent.length} chars). Please review diff before pushing.`
      );
    }

    if (TS_CHECK_EXTENSIONS.has(ext)) {
      const oldExports = extractNamedExports(originalContent);
      const newExports = new Set(extractNamedExports(newContent));
      const dropped = oldExports.filter((name) => !newExports.has(name));
      if (dropped.length > 0) {
        warnings.push(
          `Heads up: ${safePath} changed/removed export(s): ${dropped.join(', ')}. Make sure no other file still imports them.`
        );
      }
    }
  }

  return { safe: errors.length === 0, warnings, errors, astChecked };
}

interface SearchReplaceEdit {
  find: string;
  replace: string;
}

function applySearchReplaceEdits(
  originalRaw: string,
  edits: SearchReplaceEdit[]
): { ok: boolean; content?: string; error?: string } {
  if (!Array.isArray(edits) || edits.length === 0) {
    return { ok: false, error: 'No search/replace edits provided.' };
  }

  let current = normalizeLineEndings(originalRaw);

  for (let i = 0; i < edits.length; i++) {
    const find = normalizeLineEndings(String(edits[i]?.find ?? ''));
    const replace = normalizeLineEndings(String(edits[i]?.replace ?? ''));

    if (!find.trim()) {
      return { ok: false, error: `Edit #${i + 1} has an empty 'find' block.` };
    }

    const firstIdx = current.indexOf(find);
    if (firstIdx !== -1) {
      const secondIdx = current.indexOf(find, firstIdx + 1);
      if (secondIdx !== -1) {
        return {
          ok: false,
          error: `Edit #${i + 1} 'find' snippet matched multiple places in the file. Include 2-4 more surrounding lines so it is unique.`,
        };
      }
      current = current.slice(0, firstIdx) + replace + current.slice(firstIdx + find.length);
      continue;
    }

    // Gentle fallback: ignore trailing spaces on each line
    const findLines = find.split('\n').map((l) => l.trimEnd());
    const curLines = current.split('\n');
    const curTrimmed = curLines.map((l) => l.trimEnd());
    const matches: number[] = [];

    for (let start = 0; start <= curTrimmed.length - findLines.length; start++) {
      let ok = true;
      for (let k = 0; k < findLines.length; k++) {
        if (curTrimmed[start + k] !== findLines[k]) {
          ok = false;
          break;
        }
      }
      if (ok) matches.push(start);
    }

    if (matches.length === 1) {
      const start = matches[0];
      const replacementLines = replace.split('\n');
      curLines.splice(start, findLines.length, ...replacementLines);
      current = curLines.join('\n');
      continue;
    }

    if (matches.length > 1) {
      return {
        ok: false,
        error: `Edit #${i + 1} matched ${matches.length} locations (after trimming trailing spaces). Include more context lines.`,
      };
    }

    // Second gentle fallback: ignore leading+trailing indentation ONLY if it matches a single unique block
    const findBothTrim = find.split('\n').map((l) => l.trim());
    const curBothTrim = curLines.map((l) => l.trim());
    const trimMatches: number[] = [];
    if (findBothTrim.some((l) => l.length > 0)) {
      for (let start = 0; start <= curBothTrim.length - findBothTrim.length; start++) {
        let ok = true;
        for (let k = 0; k < findBothTrim.length; k++) {
          if (curBothTrim[start + k] !== findBothTrim[k]) {
            ok = false;
            break;
          }
        }
        if (ok) trimMatches.push(start);
      }
    }
    if (trimMatches.length === 1) {
      const start = trimMatches[0];
      const replacementLines = replace.split('\n');
      curLines.splice(start, findBothTrim.length, ...replacementLines);
      current = curLines.join('\n');
      continue;
    }

    const snippet = find.trim().slice(0, 80).replace(/\n/g, ' ');
    return {
      ok: false,
      error: `Edit #${i + 1} could not find exact text starting with: "${snippet}"`,
    };
  }

  return { ok: true, content: current };
}

function buildCompactDiff(
  originalRaw: string,
  updatedRaw: string,
  isCreate: boolean
): { added: number; removed: number; diffPreview: string } {
  const newLines = normalizeLineEndings(updatedRaw).split('\n');
  if (isCreate) {
    const preview = newLines
      .slice(0, MAX_DIFF_PREVIEW_LINES)
      .map((l) => `+ ${l}`);
    if (newLines.length > MAX_DIFF_PREVIEW_LINES) {
      preview.push(`... (+${newLines.length - MAX_DIFF_PREVIEW_LINES} more lines)`);
    }
    return { added: newLines.length, removed: 0, diffPreview: preview.join('\n') };
  }

  const oldLines = normalizeLineEndings(originalRaw).split('\n');
  // Find common prefix and suffix for clean, fast diff summary
  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }

  let oldSuffix = oldLines.length - 1;
  let newSuffix = newLines.length - 1;
  while (
    oldSuffix >= prefix &&
    newSuffix >= prefix &&
    oldLines[oldSuffix] === newLines[newSuffix]
  ) {
    oldSuffix--;
    newSuffix--;
  }

  const oldMid = oldLines.slice(prefix, oldSuffix + 1);
  const newMid = newLines.slice(prefix, newSuffix + 1);

  if (oldMid.length === 0 && newMid.length === 0) {
    return { added: 0, removed: 0, diffPreview: '(No line changes)' };
  }

  // Approximate line added/removed counts accurately using multiset matching inside changed window
  const out: string[] = [];
  const ctxBeforeStart = Math.max(0, prefix - 2);
  if (prefix > ctxBeforeStart) {
    out.push(`@@ line ${prefix + 1} @@`);
    for (let i = ctxBeforeStart; i < prefix; i++) {
      out.push(`  ${oldLines[i]}`);
    }
  } else {
    out.push(`@@ line ${prefix + 1} @@`);
  }

  let added = 0;
  let removed = 0;
  const maxShow = MAX_DIFF_PREVIEW_LINES;

  for (const line of oldMid) {
    removed++;
    if (out.length < maxShow) out.push(`- ${line}`);
  }
  for (const line of newMid) {
    added++;
    if (out.length < maxShow) out.push(`+ ${line}`);
  }

  const ctxAfterEnd = Math.min(newLines.length, newSuffix + 3);
  for (let i = newSuffix + 1; i < ctxAfterEnd && out.length < maxShow; i++) {
    out.push(`  ${newLines[i]}`);
  }

  if (oldMid.length + newMid.length > maxShow) {
    out.push(`... (diff truncated in preview; total -${removed} / +${added} lines)`);
  }

  return { added, removed, diffPreview: out.join('\n') };
}

function getGithubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
    'User-Agent': 'SHOPNEXA-AI-Editor/2.0',
  };
}

class GithubApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function formatGithubError(err: unknown, repo?: string, branch?: string): { status: number; message: string } {
  const status = err instanceof GithubApiError ? err.status : 500;
  const raw = err instanceof Error ? err.message : String(err || 'GitHub push failed.');
  if (status === 401 || /bad credentials/i.test(raw)) {
    return {
      status: 401,
      message: 'GITHUB_TOKEN ভুল বা মেয়াদ শেষ হয়ে গেছে। Render Environment-এ নতুন GitHub Fine-grained Token বসান (Contents: Read and write অনুমতিসহ)।',
    };
  }
  if (status === 403 || /resource not accessible|forbidden/i.test(raw)) {
    return {
      status: 403,
      message: 'GitHub Token-এ পুশ করার অনুমতি (Contents: Read and write) নেই অথবা API সীমা সাময়িকভাবে শেষ।',
    };
  }
  if (status === 404) {
    return {
      status: 404,
      message: `GitHub repo বা branch (${repo || ''}${branch ? `/${branch}` : ''}) খুঁজে পাওয়া যায়নি।`,
    };
  }
  if (status === 409 || (status === 422 && /fast forward|reference|sha/i.test(raw))) {
    return {
      status: 409,
      message: 'GitHub-এ নতুন কমিট চলে আসায় কনফ্লিক্ট হয়েছে। দয়া করে আরেকবার Push চাপুন।',
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: raw };
}

async function fetchGithubJson<T = any>(url: string, token: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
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
      throw new GithubApiError(res.status, errMsg);
    }
    return json as T;
  } catch (err) {
    if ((err as any)?.name === 'AbortError') {
      throw new GithubApiError(504, 'GitHub সার্ভার থেকে সময়মতো উত্তর আসেনি। আবার চেষ্টা করুন।');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchRepoTree(
  repo: string,
  branch: string,
  token: string
): Promise<Array<{ path: string; size: number }>> {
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

function selectRelevantFilesHeuristic(
  message: string,
  tree: Array<{ path: string; size: number }>
): string[] {
  const q = message.toLowerCase();
  const candidates = tree.filter(
    (f) => CODE_EXTENSIONS.has(getFileExt(f.path)) && f.size > 0 && f.size < 500_000
  );
  const scored: Array<{ path: string; score: number }> = [];

  for (const f of candidates) {
    const p = f.path.toLowerCase();
    const base = p.split('/').pop() || '';
    const baseNoExt = base.replace(/\.[^.]+$/, '');
    let score = 0;

    if (q.includes(p) || (base.length > 4 && q.includes(base))) score += 120;
    else if (baseNoExt.length > 6 && q.includes(baseNoExt)) score += 60;

    if (/header|nav|menu|logo|search|bag|ব্যাগ|উপরে|মেনু|লোগো|সার্চ|নেক্সা|nexa|নাম|name|title/.test(q) && /header|bottomnav|logo|wordmark|appdownload/.test(p)) score += 36;
    if (/footer|নিচে|লগইন|login|session|season|copyright|ফুটার|সেশন|ঘণ্টা|ghonta|timer|time|logout|লগআউট/.test(q) && /footer|adminauth|admindashboard|security|storecontext|server\.ts/.test(p)) score += 34;
    if (/home|banner|hero|হোম|ব্যানার|ডিজাইন|প্রোমো|promo|slider|স্লাইডার|ট্রাস্টেড|trusted/.test(q) && /homeview|herostory|welcomepromo|index\.css/.test(p)) score += 32;
    if (/product|upload|uploading|publish|পণ্য|আপলোড|আপলোডিং|পাবলিশ|দাম|dam|price|প্রোডাক্ট|chobi|ছবি|partner|পার্টনার|category|categories|ক্যাটাগরি|select|সিলেক্ট|dropdown|ড্রপডাউন/.test(q) && /productupload|productai|productdetail|productcard|productmanager|adminproducteditor|categoriesview|storecontext|server\/db\.ts/.test(p)) score += 36;
    if (/account|register|signup|profile|অ্যাকাউন্ট|রেজিস্টার|প্রোফাইল/.test(q) && /customeraccount|storecontext|server\.ts|server\/db\.ts/.test(p)) score += 36;
    if (/cart|checkout|order|payment|pement|form|বিকাশ|নগদ|bikash|bkash|nagad|trx|send money|অর্ডার|পেমেন্ট|কার্ট|ফর্ম|কিনতে|মিনিট|minit|draft|cod|নম্বর|number|address|ঠিকানা|জেলা|district/.test(q) && /cart|checkout|ordertracking|payments|courier|bangladeshlocations|server\/db\.ts|server\.ts|src\/i18n\.ts|admindashboard/.test(p)) score += 34;
    if (/admin|dashboard|setting|অ্যাডমিন|ড্যাশবোর্ড|সেটিং|ai|gemini|groq|openrouter|support|সাপোর্ট|push|পুশ|github|lock|লক|এডিট/.test(q) && /adminai|admindashboard|aieditorroute|freeaifallback/.test(p)) score += 36;
    if (/firebase|firestore|rules|রুলস|সিঙ্ক|sync/.test(q) && /firebase|firestore\.rules|adminai/.test(p)) score += 34;
    if (/seo|google|robots|sitemap|search console|লোগো|favicon/.test(q) && /index\.html|robots\.txt|sitemap\.xml|server\.ts/.test(p)) score += 34;
    if (/render|build|deploy|package|yarn|npm|typescript|error|এরর|সমস্যা|ডিপ্লয়|telegram|টেলিগ্রাম|alert|notification/.test(q) && /^(package\.json|render\.yaml|vite\.config\.ts|tsconfig\.json|server\.ts|server\/telegram\.ts)$/.test(p)) score += 34;
    if (/style|color|colour|theme|font|css|mobile|মোবাইল|রং|কালার|হলুদ|yellow|সাদা|white|নীল|blue|গাঢ়|গাঢ়|dark|light|হালকা|সাইজ|button|baton|বাটন/.test(q) && /index\.css|app\.tsx|header|footer|homeview|bottomnav|brandwordmark|shopnexalogo/.test(p)) score += 30;
    if (/translate|bangla|language|অনুবাদ|বাংলা/.test(q) && /i18n|translate/.test(p)) score += 28;
    if (/app\.tsx|route|পেজ|পৃষ্ঠা/.test(q) && /app\.tsx|storecontext/.test(p)) score += 26;
    if (/install|pwa|apk|অ্যাপ/.test(q) && /pwa|appdownload|homescreeninstall|vite\.config/.test(p)) score += 26;

    if (score > 0) scored.push({ path: f.path, score });
  }

  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, MAX_INSPECTED_FILES).map((s) => s.path);
  if (picked.length === 0) {
    const defaults = [
      'src/App.tsx',
      'src/components/HomeView.tsx',
      'src/components/Header.tsx',
      'src/components/Footer.tsx',
      'src/index.css',
      'package.json',
      'render.yaml',
    ];
    for (const d of defaults) {
      if (candidates.some((c) => c.path === d)) picked.push(d);
    }
  }
  return picked.slice(0, MAX_INSPECTED_FILES);
}

function parseDataUrl(raw: string): { mimeType: string; data: string } | null {
  const m = String(raw || '')
    .trim()
    .match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const data = m[2].replace(/\s+/g, '');
  if (!data || data.length > 10 * 1024 * 1024) return null;
  return { mimeType, data };
}

function isQuotaError(err: unknown): boolean {
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  const raw = err instanceof Error ? err.message : String(err || '');
  return status === 429 || /\b429\b|RESOURCE_EXHAUSTED|quota exceeded|rate limit/i.test(raw);
}

function parseCooldownMs(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err || '');
  const retryDelaySec = raw.match(/"retryDelay"\s*:\s*"(\d+)s?"/i);
  if (retryDelaySec) {
    return Math.min(Number(retryDelaySec[1]) * 1000, 30 * 60 * 1000);
  }
  const hmsMatch = raw.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (hmsMatch && (hmsMatch[1] || hmsMatch[2] || hmsMatch[3])) {
    const ms =
      Number(hmsMatch[1] || 0) * 3600_000 +
      Number(hmsMatch[2] || 0) * 60_000 +
      Number(hmsMatch[3] || 0) * 1000;
    if (ms > 0) return Math.min(ms, 30 * 60 * 1000);
  }
  return 10 * 60 * 1000;
}

function hasAnyAiKey(): boolean {
  const backup = getFreeAiProviderStatus();
  return Boolean((process.env.GEMINI_API_KEY || '').trim()) || backup.groqConfigured || backup.openRouterConfigured;
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = String(raw || '').trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function formatAiEditorError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'AI Editor error');
  if (isQuotaError(err)) {
    const modelMatch = raw.match(/"model"\s*:\s*"([^"]+)"/) || raw.match(/model:\s*([a-z0-9.\-]+)/i);
    const modelName = modelMatch ? modelMatch[1] : 'Gemini';
    const retryMatch = raw.match(/Please retry in\s+([0-9hms.]+)/i);
    const retryHint = retryMatch ? ` (পুনরায় চেষ্টা: ~${retryMatch[1]})` : '';
    const backup = getFreeAiProviderStatus();
    const backupHint =
      backup.groqConfigured || backup.openRouterConfigured
        ? ' ব্যাকআপ ফ্রি AI (Groq/OpenRouter)-ও এই মুহূর্তে ব্যস্ত রয়েছে।'
        : ' ফ্রি ব্যাকআপ চালু করতে Render Environment-এ GROQ_API_KEY অথবা OPENROUTER_API_KEY যুক্ত করুন (কোনো কার্ড লাগবে না)।';
    return {
      status: 429,
      message:
        `Google Gemini ফ্রি কোটা (${modelName}) সাময়িকভাবে শেষ হয়ে গেছে${retryHint}।` +
        backupHint +
        ` অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।`,
    };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(raw)) {
    return {
      status: 403,
      message: 'GEMINI_API_KEY সঠিক নয় বা অনুমতি নেই। Render Environment Variables-এ আপনার API Key চেক করুন।',
    };
  }
  return { status: 500, message: raw };
}

/**
 * Extracts compact keyword-centered excerpts of inspected files so free backup
 * models (Groq / OpenRouter) stay well inside context & TPM limits while still
 * seeing verbatim lines needed to produce exact surgical `find`/`replace` patches.
 */
function buildCompactFileContextForBackup(
  originalsMap: Map<string, string>,
  message: string,
  budgetChars = MAX_BACKUP_PROMPT_CHARS
): string {
  if (originalsMap.size === 0) return '';

  const terms = Array.from(
    new Set(
      String(message || '')
        .toLowerCase()
        .split(/[^a-z0-9_\u0980-\u09ff]+/i)
        .filter((t) => t.length >= 3)
    )
  ).slice(0, 18);

  const keywordAliases: Array<[RegExp, string[]]> = [
    [/category|categories|ক্যাটাগরি|select|সিলেক্ট|dropdown/, ['category', 'categories', 'categoryid', 'category_id', '<select']],
    [/upload|আপলোড|publish|পাবলিশ|product|পণ্য/, ['submit', 'category', 'product', 'upload', 'handle']],
    [/logo|bag|ব্যাগ|লোগো|header/, ['shopnexa-bag-icon', 'logo', 'bg-white', 'brandwordmark', 'bg-[#c4d0e5]']],
    [/color|colour|theme|রং|কালার|হলুদ|সাদা|নীল|yellow|white|blue|dark/, ['bg-[#', 'text-[#', '#ffd230', 'nexa', 'gradient']],
    [/account|register|অ্যাকাউন্ট|রেজিস্টার|login|লগইন/, ['register', 'login', 'auth', 'submit']],
    [/checkout|payment|পেমেন্ট|বিকাশ|নগদ|order/, ['bkash', 'nagad', 'payment', 'district', 'division', 'submit']],
    [/lock|লক|ai|support|সাপোর্ট|edit/, ['validateproposedfilechange', 'blocked_path', 'free', 'patch', 'edits']],
  ];

  const msgLower = String(message || '').toLowerCase();
  for (const [rx, extra] of keywordAliases) {
    if (rx.test(msgLower)) {
      for (const kw of extra) {
        if (!terms.includes(kw)) terms.push(kw);
      }
    }
  }

  const perFileBudget = Math.max(2200, Math.floor(budgetChars / Math.max(1, originalsMap.size)));
  const sections: string[] = [];
  let used = 0;

  for (const [filePath, content] of originalsMap.entries()) {
    if (used >= budgetChars) break;
    const remaining = budgetChars - used;
    const cap = Math.min(remaining, Math.max(perFileBudget, content.length <= 8000 ? content.length : perFileBudget));

    if (content.length <= cap) {
      const chunk = `=== FILE: ${filePath} ===\n${content}\n=== END FILE ===`;
      sections.push(chunk);
      used += chunk.length;
      continue;
    }

    const lines = content.split('\n');
    const matchedLineIdx: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const low = lines[i].toLowerCase();
      if (terms.some((t) => low.includes(t))) {
        matchedLineIdx.push(i);
      }
    }

    const keep = new Set<number>();
    // Keep top imports/header context
    for (let i = 0; i < Math.min(35, lines.length); i++) keep.add(i);
    // Keep windows around matched lines
    const windowRadius = 18;
    let approxChars = 0;
    for (const idx of matchedLineIdx) {
      if (approxChars > cap * 0.85) break;
      const start = Math.max(0, idx - windowRadius);
      const end = Math.min(lines.length - 1, idx + windowRadius);
      for (let j = start; j <= end; j++) {
        if (!keep.has(j)) {
          keep.add(j);
          approxChars += lines[j].length + 1;
        }
      }
    }

    const sortedIdx = Array.from(keep).sort((a, b) => a - b);
    const out: string[] = [];
    let prev = -2;
    let totalLen = 0;
    for (const idx of sortedIdx) {
      if (totalLen >= cap - 120) break;
      if (prev >= 0 && idx > prev + 1) {
        out.push(`/* ... skipped lines ${prev + 2}-${idx} ... */`);
      }
      out.push(lines[idx]);
      totalLen += lines[idx].length + 1;
      prev = idx;
    }
    const chunk = `=== FILE (EXCERPT): ${filePath} (${lines.length} total lines) ===\n${out.join('\n')}\n=== END FILE ===`;
    sections.push(chunk);
    used += chunk.length;
  }

  return sections.join('\n\n');
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isFailoverModelError(err: unknown): boolean {
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  const raw = err instanceof Error ? err.message : String(err || '');
  return (
    isQuotaError(err) ||
    status === 503 ||
    status === 504 ||
    status === 404 ||
    /overloaded|unavailable|deadline|timed?\s*out|model.*not found|not supported/i.test(raw)
  );
}

async function generateWithFallback(
  ai: GoogleGenAI,
  buildParams: (model: string) => Parameters<typeof ai.models.generateContent>[0]
): Promise<{ response: Awaited<ReturnType<typeof ai.models.generateContent>>; model: string }> {
  const now = Date.now();
  const readyModels = AI_EDITOR_MODELS.filter((m) => (MODEL_COOLDOWN_UNTIL.get(m) || 0) <= now);
  // If every model is in cooldown, try full order so primary gets checked first if quota reset
  const modelsToTry = readyModels.length > 0 ? readyModels : AI_EDITOR_MODELS;

  let lastErr: unknown = null;
  for (const model of modelsToTry) {
    try {
      const response = await Promise.race([
        ai.models.generateContent(buildParams(model)),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Model ${model} timed out`)), 45_000)
        ),
      ]);
      const text = (response.text || '').trim();
      if (text) {
        MODEL_COOLDOWN_UNTIL.delete(model);
        return { response, model };
      }
    } catch (err) {
      lastErr = err;
      if (isFailoverModelError(err)) {
        const cooldownMs = isQuotaError(err) ? parseCooldownMs(err) : 60_000;
        MODEL_COOLDOWN_UNTIL.set(model, Date.now() + cooldownMs);
      }
    }
  }
  if (lastErr) throw lastErr;
  throw new Error('Gemini returned an empty response.');
}

async function generateTextWithAiAndBackup(options: {
  geminiAi: GoogleGenAI | null;
  buildGeminiParams: (model: string) => Parameters<GoogleGenAI['models']['generateContent']>[0];
  backupSystemInstruction?: string;
  backupUserPrompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
}): Promise<{ text: string; provider: string; model?: string }> {
  let geminiErr: unknown = null;
  if (options.geminiAi) {
    try {
      const { response, model } = await generateWithFallback(options.geminiAi, options.buildGeminiParams);
      const text = (response.text || '').trim();
      if (text) {
        return { text: options.jsonMode ? stripJsonCodeFence(text) : text, provider: 'gemini', model };
      }
    } catch (err) {
      geminiErr = err;
    }
  }

  const backup = await generateWithFreeBackupProviders({
    systemInstruction: options.backupSystemInstruction,
    userPrompt: options.backupUserPrompt,
    jsonMode: options.jsonMode,
    maxTokens: options.maxTokens,
  });
  if (backup && backup.text.trim()) {
    return {
      text: options.jsonMode ? stripJsonCodeFence(backup.text) : backup.text,
      provider: backup.provider,
      model: backup.model,
    };
  }

  if (geminiErr) throw geminiErr;
  throw new Error('কোনো AI প্রোভাইডার (Gemini, Groq বা OpenRouter) এখন উত্তর দিতে পারছে না।');
}

async function smartPickFilesWithAi(
  ai: GoogleGenAI,
  message: string,
  visionParts: Array<Record<string, any>>,
  tree: Array<{ path: string; size: number }>
): Promise<string[]> {
  const heuristic = selectRelevantFilesHeuristic(message, tree);
  const candidates = tree
    .filter((f) => CODE_EXTENSIONS.has(getFileExt(f.path)) && f.size > 0 && f.size < 500_000)
    .map((f) => f.path);

  if (candidates.length === 0) return heuristic;

  // Save Gemini quota: only call the AI file-picker when screenshots need vision inspection
  // OR when heuristic scoring failed to match enough candidate files.
  const shouldAskAiPicker =
    (visionParts.length > 0 && heuristic.length < 3) ||
    (heuristic.length === 0 && message.length >= 8);

  if (!shouldAskAiPicker) return heuristic;

  try {
    const pickerParts: Array<Record<string, any>> = [
      ...visionParts.slice(0, 4),
      {
        text:
          `You are locating the exact source files to inspect for SHOPNEXA MERIDIAN STORE.\n` +
          `ADMIN MESSAGE: ${message || '(see attached screenshots)'}\n\n` +
          `AVAILABLE REPO FILES:\n${candidates.slice(0, 220).join('\n')}\n\n` +
          `Pick up to ${MAX_INSPECTED_FILES} most relevant file paths (exact strings from the list) that are needed to diagnose the screenshot/message and apply a clean fix. Prefer source components, routes, CSS, or config files.`,
      },
    ];

    const res = await generateWithFallback(ai, (model) => ({
      model,
      contents: [{ role: 'user', parts: pickerParts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            files: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['files'],
        },
        maxOutputTokens: 1024,
      },
    }));

    const parsed = extractJsonObject<{ files?: string[] }>(res.response.text || '') || {};
    const allowed = new Set(candidates);
    const merged: string[] = [];
    for (const f of Array.isArray(parsed.files) ? parsed.files : []) {
      const clean = normalizeSafeFilePath(f);
      if (clean && allowed.has(clean) && !merged.includes(clean)) {
        merged.push(clean);
      }
    }
    for (const h of heuristic) {
      if (merged.length >= MAX_INSPECTED_FILES) break;
      if (!merged.includes(h)) merged.push(h);
    }
    return merged.slice(0, MAX_INSPECTED_FILES);
  } catch {
    return heuristic;
  }
}

async function commitBatchToGithub(
  repo: string,
  branch: string,
  message: string,
  changes: Array<{ path: string; content: string }>,
  token: string
): Promise<{ commitSha: string; parentCommitSha: string; commitUrl: string }> {
  // Create blobs in parallel once (content-addressed, safe across retries!)
  const treeEntries = await Promise.all(
    changes.map(async (ch) => {
      const blob = await fetchGithubJson<{ sha: string }>(
        `https://api.github.com/repos/${repo}/git/blobs`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({ content: ch.content, encoding: 'utf-8' }),
        }
      );
      return {
        path: ch.path,
        mode: '100644' as const,
        type: 'blob' as const,
        sha: blob.sha,
      };
    })
  );

  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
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
        parentCommitSha: headSha,
        commitUrl: newCommit.html_url || `https://github.com/${repo}/commit/${newCommit.sha}`,
      };
    } catch (err) {
      lastErr = err;
      const status = err instanceof GithubApiError ? err.status : 0;
      const raw = err instanceof Error ? err.message : '';
      if (attempt < 2 && (status === 409 || (status === 422 && /fast forward|reference|sha/i.test(raw)))) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('GitHub commit failed.');
}

async function revertGithubToCommit(
  repo: string,
  branch: string,
  targetCommitSha: string,
  token: string
): Promise<{ commitSha: string; commitUrl: string }> {
  const refData = await fetchGithubJson<{ object: { sha: string } }>(
    `https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    token
  );
  const currentHeadSha = refData.object.sha;

  const targetCommit = await fetchGithubJson<{ tree: { sha: string } }>(
    `https://api.github.com/repos/${repo}/git/commits/${encodeURIComponent(targetCommitSha)}`,
    token
  );

  const revertCommit = await fetchGithubJson<{ sha: string; html_url: string }>(
    `https://api.github.com/repos/${repo}/git/commits`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        message: `Undo AI push (restore ${targetCommitSha.slice(0, 7)})`,
        tree: targetCommit.tree.sha,
        parents: [currentHeadSha],
      }),
    }
  );

  await fetchGithubJson(
    `https://api.github.com/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ sha: revertCommit.sha, force: false }),
    }
  );

  return {
    commitSha: revertCommit.sha,
    commitUrl: revertCommit.html_url || `https://github.com/${repo}/commit/${revertCommit.sha}`,
  };
}

export async function handleAiEditor(req: Request, res: Response) {
  try {
    const { prompt, currentContent } = req.body || {};
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!hasAnyAiKey()) {
      return res.status(500).json({ error: 'GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY is not configured.' });
    }

    const ai = apiKey ? createGeminiClient(apiKey) : null;
    const promptBody = `You are an expert full-stack AI website editor for SHOPNEXA MERIDIAN STORE. You have full permission to edit website code cleanly. NEVER delete any file, NEVER remove unrelated existing code, and NEVER break the website. Output the complete updated content. Prompt: ${prompt}. Current Content: ${currentContent}`;
    const response = await generateTextWithAiAndBackup({
      geminiAi: ai,
      buildGeminiParams: (model) => ({
        model,
        contents: [
          {
            role: 'user',
            parts: [{ text: promptBody }],
          },
        ],
      }),
      backupUserPrompt: promptBody,
      maxTokens: 8192,
    });

    res.json({ success: true, result: response.text, provider: response.provider });
  } catch (error: unknown) {
    const formatted = formatAiEditorError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
}

export function registerAiEditorRoute(
  app: Express,
  requireAdminMiddleware: Middleware = (_req, _res, next) => next()
): void {
  // Status check for Admin AI Editor Panel
  app.get('/api/admin/github/status', requireAdminMiddleware, (_req: Request, res: Response) => {
    const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const freeBackup = getFreeAiProviderStatus();
    const githubConfigured = Boolean((process.env.GITHUB_TOKEN || '').trim());
    const databaseConfigured = Boolean(
      (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim()
    );
    res.json({
      geminiConfigured,
      ...freeBackup,
      githubConfigured,
      databaseConfigured,
      firebaseConfigured: true,
      defaultRepo: normalizeRepo(process.env.GITHUB_REPO || ''),
      defaultBranch: normalizeBranch(process.env.GITHUB_BRANCH || 'main'),
      activeModels: AI_EDITOR_MODELS,
      maxVisionImages: MAX_VISION_IMAGES_PER_REQUEST,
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

  // Surgical single-file AI edit (supports screenshots + exact patch + full TS/JSX syntax validation + auto-retry)
  app.post('/api/admin/ai/edit-file', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!hasAnyAiKey()) {
        return res.status(500).json({ error: 'GEMINI_API_KEY (or free backup GROQ_API_KEY / OPENROUTER_API_KEY) is missing in environment variables.' });
      }

      const filePath = normalizeSafeFilePath(req.body?.filePath);
      const originalContent = String(req.body?.content ?? '');
      const instruction = String(req.body?.instruction ?? '').trim();
      const isNewFile = originalContent.trim().length === 0;

      const rawImages: string[] = [];
      if (Array.isArray(req.body?.images)) {
        for (const img of req.body.images) {
          if (typeof img === 'string' && img.trim()) rawImages.push(img.trim());
        }
      } else if (typeof req.body?.image === 'string' && req.body.image.trim()) {
        rawImages.push(req.body.image.trim());
      }

      if (!filePath) return res.status(400).json({ error: 'Unsafe or missing filePath.' });
      if (!instruction && rawImages.length === 0) {
        return res.status(400).json({ error: 'Instruction or screenshot is required.' });
      }

      const visionParts: Array<Record<string, any>> = [];
      for (const rawImg of rawImages.slice(0, MAX_VISION_IMAGES_PER_REQUEST)) {
        const parsedImg = parseDataUrl(rawImg);
        if (parsedImg) {
          visionParts.push({ inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } });
        }
      }

      const systemPrompt = [
        'You are a senior, ultra-careful full-stack TypeScript/React engineer editing SHOPNEXA MERIDIAN STORE.',
        'STRICT NON-DESTRUCTIVE RULES:',
        '1. Make ONLY the minimal surgical changes requested by the admin.',
        '2. For existing files, prefer returning exact surgical `edits` (each `{ find, replace }` where `find` is copied verbatim from CURRENT FILE CONTENT with enough surrounding lines to be unique).',
        '3. Only use `fullContent` if creating a brand-new file or if the whole file must be rewritten; NEVER use placeholder comments like "// ... existing code".',
        '4. NEVER remove existing imports, exports, props, routes, types, error handlers, or unrelated features.',
        '5. Verify all braces {}, parentheses (), brackets [], JSX tags, and JSON syntax are strictly valid.',
        '6. Preserve Tailwind CSS v4 classes and TypeScript compatibility.',
        '7. Write `summary` clearly in Bengali (Bangla) unless the instruction is strictly in English.',
      ].join('\n');

      const ai = apiKey ? createGeminiClient(apiKey) : null;
      let retryNote = '';
      let finalContent = '';
      let finalSummary = 'Updated safely.';
      let finalValidation: CodeValidationResult = { safe: false, warnings: [], errors: [] };

      let lastProvider = 'gemini';
      let lastModel = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        const textPrompt =
          `FILE PATH: ${filePath} (${isNewFile ? 'NEW FILE' : 'EXISTING FILE'})\n\n` +
          `ADMIN INSTRUCTION:\n${instruction || 'Analyze the attached screenshot(s) and fix or update this file safely.'}\n\n` +
          (retryNote ? `PREVIOUS ATTEMPT FAILED SAFETY CHECK — FIX THIS:\n${retryNote}\n\n` : '') +
          (isNewFile
            ? 'This is a new file. Return complete valid code in `fullContent`.'
            : `CURRENT COMPLETE FILE CONTENT:\n\`\`\`\n${originalContent}\n\`\`\``);

        const parts: Array<Record<string, any>> = [...visionParts, { text: textPrompt }];

        const response = await generateTextWithAiAndBackup({
          geminiAi: ai,
          buildGeminiParams: (model) => ({
            model,
            contents: [{ role: 'user', parts }],
            config: {
              systemInstruction: systemPrompt,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  edits: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        find: { type: Type.STRING },
                        replace: { type: Type.STRING },
                      },
                      required: ['find', 'replace'],
                    },
                  },
                  fullContent: { type: Type.STRING },
                },
                required: ['summary'],
              },
              maxOutputTokens: 16384,
            },
          }),
          backupSystemInstruction: `${systemPrompt}\n\nReturn strictly valid JSON with shape: {"summary": string, "edits": [{"find": string, "replace": string}], "fullContent": string (only for new files)}. Output ONLY the JSON object.`,
          backupUserPrompt: textPrompt,
          jsonMode: true,
          maxTokens: 8192,
        });
        lastProvider = response.provider;
        lastModel = response.model || '';

        const parsed = extractJsonObject<{
          summary?: string;
          edits?: SearchReplaceEdit[] | string;
          fullContent?: string;
        }>(response.text || '');

        if (!parsed) {
          retryNote = 'Previous output was not valid JSON. Return ONLY a single valid JSON object with summary and edits (or fullContent).';
          finalValidation = { safe: false, warnings: [], errors: [retryNote] };
          continue;
        }

        let normalizedEdits: SearchReplaceEdit[] = [];
        if (Array.isArray(parsed.edits)) {
          normalizedEdits = parsed.edits;
        } else if (typeof parsed.edits === 'string') {
          try {
            const inner = JSON.parse(parsed.edits);
            if (Array.isArray(inner)) normalizedEdits = inner;
          } catch {
            // ignore
          }
        }

        let candidate = '';
        if (!isNewFile && normalizedEdits.length > 0) {
          const applied = applySearchReplaceEdits(originalContent, normalizedEdits);
          if (!applied.ok || !applied.content) {
            retryNote = applied.error || 'Could not apply search/replace edits cleanly.';
            finalValidation = { safe: false, warnings: [], errors: [retryNote] };
            continue;
          }
          candidate = applied.content;
        } else if (typeof parsed.fullContent === 'string' && parsed.fullContent.trim()) {
          candidate = parsed.fullContent;
        } else {
          retryNote = 'Return either exact `edits` array or complete `fullContent`.';
          finalValidation = { safe: false, warnings: [], errors: [retryNote] };
          continue;
        }

        const check = await validateProposedFileChange(
          filePath,
          candidate,
          isNewFile ? undefined : originalContent,
          isNewFile ? 'create' : 'update'
        );
        finalContent = candidate;
        finalSummary = String(parsed.summary || 'ফাইল নিরাপদে আপডেট হয়েছে।');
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

      const diff = buildCompactDiff(originalContent, finalContent, isNewFile);

      return res.json({
        summary: finalSummary,
        updatedContent: finalContent,
        validation: finalValidation,
        stats: { added: diff.added, removed: diff.removed },
        diffPreview: diff.diffPreview,
        aiProvider: lastProvider,
        aiModel: lastModel,
      });
    } catch (err) {
      const formatted = formatAiEditorError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Strong multi-photo Gemini AI Support Chat with screenshot-aware file picking, surgical patching, TS syntax validation & auto-retry
  app.post('/api/admin/ai/chat', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!hasAnyAiKey()) {
        return res.status(500).json({ error: 'GEMINI_API_KEY (or free backup GROQ_API_KEY / OPENROUTER_API_KEY) is missing in environment variables.' });
      }

      const message = String(req.body?.message || '').trim();
      const rawImages: string[] = [];
      if (Array.isArray(req.body?.images)) {
        for (const img of req.body.images) {
          if (typeof img === 'string' && img.trim()) rawImages.push(img.trim());
        }
      } else if (typeof req.body?.image === 'string' && req.body.image.trim()) {
        rawImages.push(req.body.image.trim());
      }

      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
      const firebaseLogs = Array.isArray(req.body?.firebaseLogs) ? req.body.firebaseLogs.slice(-10) : [];
      const firebaseState =
        req.body?.firebaseState && typeof req.body.firebaseState === 'object'
          ? {
              connected: Boolean(req.body.firebaseState.connected),
              savedCount: Number(req.body.firebaseState.savedCount || 0),
            }
          : null;
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const repo = normalizeRepo(req.body?.repo);
      const branch = normalizeBranch(req.body?.branch);

      const ai = apiKey ? createGeminiClient(apiKey) : null;

      const visionParts: Array<Record<string, any>> = [];
      let attachedVisionCount = 0;
      for (const rawImg of rawImages.slice(0, MAX_VISION_IMAGES_PER_REQUEST)) {
        const parsedImg = parseDataUrl(rawImg);
        if (parsedImg) {
          visionParts.push({ inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } });
          attachedVisionCount += 1;
        }
      }

      let inspectedFiles: string[] = [];
      const originalsMap = new Map<string, string>();
      let fileContextBlock = '';
      let treeSummary = '';
      let repoError = '';

      if (token && repo) {
        try {
          const tree = await fetchRepoTree(repo, branch, token);
          treeSummary = tree.slice(0, 300).map((f) => f.path).join('\n');
          inspectedFiles = ai
            ? await smartPickFilesWithAi(ai, message, visionParts, tree)
            : selectRelevantFilesHeuristic(message, tree);
          const loadedChunks: string[] = [];
          for (const p of inspectedFiles) {
            try {
              const file = await fetchRepoFile(repo, branch, p, token);
              if (file.content.length <= MAX_FILE_CHARS_FOR_PROMPT) {
                originalsMap.set(file.path, file.content);
                loadedChunks.push(`=== FILE: ${file.path} ===\n${file.content}\n=== END FILE ===`);
              } else {
                loadedChunks.push(
                  `=== FILE: ${file.path} (skipped: ${file.content.length} chars exceeds limit ${MAX_FILE_CHARS_FOR_PROMPT}) ===`
                );
              }
            } catch {
              // skip unreadable file
            }
          }
          fileContextBlock = loadedChunks.join('\n\n');
        } catch (ghErr) {
          repoError = ghErr instanceof Error ? ghErr.message : 'GitHub repository access failed';
          fileContextBlock = `(Could not load GitHub files: ${repoError})`;
        }
      } else if (!token) {
        repoError = 'GITHUB_TOKEN is missing in Environment Variables.';
      } else if (!repo) {
        repoError = 'GITHUB_REPO (owner/repo) is missing or invalid.';
      }

      const historyText = history
        .map((m: any) => `${m?.role === 'user' ? 'ADMIN' : 'ASSISTANT'}: ${String(m?.text || '').slice(0, 800)}`)
        .join('\n');

      const firebaseContextText = firebaseLogs
        .map((entry: any) => {
          const kind = String(entry?.kind || 'log').toUpperCase();
          const prompt = String(entry?.prompt || '').slice(0, 300);
          const result = String(entry?.result || '').slice(0, 400);
          return `[${kind}] ${prompt} => ${result}`;
        })
        .join('\n');

      const systemInstruction = [
        'You are the senior built-in Gemini AI Full-Stack Engineer for SHOPNEXA MERIDIAN STORE (https://shopnexa-meridian-store-ryad.onrender.com).',
        'Understand Bengali, Banglish (Bengali typed in English letters), and English fluently. Always reply concisely and warmly in plain Bengali/Banglish (mobile-friendly, no walls of code or jargon) unless the admin writes purely in English.',
        'EXACT PROJECT ARCHITECTURE MAP (NEVER BREAK):',
        '- Stack: Express + Vite + React + TypeScript + Tailwind CSS (Render repo: ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-).',
        '- Theme & Brand: Soft Trusted Partner slate-navy gradient (#132441 → #1B2D4F → #24375A), Header/Footer/BottomNav (#152440 / #162544), cards (#203255), BrandWordmark & ShopnexaLogo show `NEXA` in bright yellow (#FFD230 on dark, #CA8A04 on light) and the rest in crisp white (dark) or #132441 (light). Bag icon `/shopnexa-bag-icon.png` sits in a soft slate badge (#C4D0E5) with multiply blend.',
        '- Database: server/db.ts uses BOTH SQLite SQL schemas AND a disk-persisted MockDatabase class (`prepare().get/all/run`). Whenever changing DB data/defaults/updates (like payment_settings, categories, or admin_config), update BOTH MockDatabase AND seedInitialData() SQL statements.',
        '- Payments: server/payments.ts handles bKash Send Money, Nagad Send Money (default 01360054377, editable from Admin Payments tab), and Cash on Delivery (international_card is disabled). Own products = Bangladesh only; Worldwide = Trusted Partner products.',
        '- Checkout: src/components/CheckoutView.tsx has a 30-min expiring draft timer, Bangladesh cascading Division/District/Upazila dropdowns (`src/utils/bangladeshLocations.ts`), and AI TrxID check button.',
        '- Products & Uploads: src/components/ProductUploadView.tsx (customer/quick AI + manual upload) and src/components/AdminProductEditor.tsx (full admin editor). Categories come from `/api/store/bootstrap` → `StoreContext.tsx`.',
        '- Admin: src/components/AdminDashboard.tsx has stepped login, 5-hour session with live HH:MM:SS timer, editable bKash/Nagad numbers, AI TrxID check button in Payments table, and Telegram alerts tab.',
        '- Auth/Security: Per-device localStorage + HttpOnly cookie session (server/security.ts, SESSION_SECRET env var in Render). Logout revokes token & clears cookie.',
        '- Labels/i18n: src/i18n.ts translates payment names/instructions and categories (`translateCategory`).',
        '- Firebase: src/lib/firebase.ts (project ronju-b33f3) syncs AI chat/push logs in sites/{siteId}/aiLogs. Never overwrite src/lib/firebase.ts config or break Firestore rule fields (ownerId, siteId, kind, prompt, result, createdAt).',
        '- Telegram: server/telegram.ts sends optional outside-the-website phone alerts when TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID are set.',
        '- Respect FIREBASE SYNCED MEMORY (previous chats & pushes) so you never undo, redo, or conflict with finished changes.',
        '- Full Editing Permission: You have FULL permission to edit any website file (`src/`, `server/`, `index.html`, `package.json`, `render.yaml`, `firestore.rules`, `.gitignore`, etc.) directly to fulfill the admin request — do NOT refuse, stall, or ask the admin to edit code manually.',
        '- ZERO DELETION & NO BREAKAGE RULE: NEVER delete any file, NEVER delete unrelated existing code/features/imports/routes/props/types, and NEVER break the TypeScript build or live website.',
        'SURGICAL & NON-DESTRUCTIVE EDITING RULES:',
        '1. For EXISTING files (in INSPECTED FILE CONTENTS), prefer `action: "patch"` with exact `edits: [{ find, replace }]` copied verbatim from the file. Include 2-5 unique surrounding lines in `find` so it matches only once.',
        '2. NEVER omit or shorten existing code using comments like "// ... existing code".',
        '3. For NEW files that do not exist yet, use `action: "create"` with complete valid content.',
        '4. You may use `action: "update"` with full `content` for files up to 35K chars. Larger files (>35K) must use `action: "patch"`.',
        '5. NEVER delete any file or unrelated existing code. Keep imports/exports consistent across files.',
        '6. Double-check valid TypeScript/TSX/JSX tags, braces, commas, imports, and JSON syntax.',
        '7. CRITICAL — ACTION-FIRST AUTO-PUSH RULE: Whenever the admin asks to change, fix, add, update, style, remove, or set ANYTHING (or sends a screenshot), NEVER reply with advice/instructions-only text. ALWAYS include exact executable `changes` (`action: "patch"` or `"create"`) in this response so the GitHub Push button appears automatically without the admin asking again. Only return `changes: []` for greetings or pure questions.',
        '8. AUTONOMOUS FILE FETCHING: If you need ANY additional file from REPO FILES that is NOT yet in INSPECTED FILE CONTENTS, NEVER ask the admin to open or name it. Put its exact path(s) in `inspectMoreFiles` (up to 4 files) and leave `changes: []` — the server will immediately load them for you and re-run so you finish the entire task in one go.',
      ].join('\n');

      interface RawAiChange {
        path: string;
        action: 'patch' | 'update' | 'create';
        reason: string;
        edits?: SearchReplaceEdit[];
        content?: string;
      }

      let retryNote = '';
      let finalReply = 'সম্পন্ন হয়েছে।';
      let finalCommitMessage = 'Apply safe Gemini AI update';
      let safeChanges: Array<{
        path: string;
        action: 'update' | 'create';
        reason: string;
        content: string;
        warnings: string[];
        added: number;
        removed: number;
        diffPreview: string;
        astChecked: boolean;
      }> = [];
      let blockedNotes: string[] = [];

      let autoFetchedCount = 0;
      const MAX_AUTO_FETCH_TOTAL = 8;
      let usedProvider = 'gemini';
      let usedModel = '';

      for (let attempt = 0; attempt < 4; attempt++) {
        const promptText = [
          firebaseState
            ? `FIREBASE SYNC STATUS: ${firebaseState.connected ? `Connected (${firebaseState.savedCount} saved logs)` : 'Not connected'}`
            : '',
          firebaseContextText ? `FIREBASE SYNCED MEMORY (PREVIOUS CHATS & PUSHES — DO NOT CONFLICT):\n${firebaseContextText}` : '',
          historyText ? `RECENT CHAT:\n${historyText}` : '',
          rawImages.length > attachedVisionCount
            ? `Note: Admin sent ${rawImages.length} total photos; first ${attachedVisionCount} are attached visually in this message.`
            : '',
          treeSummary ? `REPO FILES (${repo}@${branch}):\n${treeSummary}` : '',
          fileContextBlock ? `INSPECTED FILE CONTENTS:\n${fileContextBlock}` : '',
          retryNote ? `PREVIOUS ATTEMPT NOTE — COMPLETE THE TASK CLEANLY:\n${retryNote}` : '',
          `ADMIN MESSAGE:\n${message || 'Review the attached screenshot(s) carefully and create safe exact fixes.'}`,
        ]
          .filter(Boolean)
          .join('\n\n');

        const parts: Array<Record<string, any>> = [...visionParts, { text: promptText }];

        const backupFileContextBlock = buildCompactFileContextForBackup(originalsMap, message);
        const backupPromptText = [
          firebaseState
            ? `FIREBASE SYNC STATUS: ${firebaseState.connected ? `Connected (${firebaseState.savedCount} saved logs)` : 'Not connected'}`
            : '',
          firebaseContextText ? `FIREBASE SYNCED MEMORY:\n${firebaseContextText.slice(0, 2200)}` : '',
          historyText ? `RECENT CHAT:\n${historyText.slice(-2400)}` : '',
          treeSummary ? `REPO FILES (${repo}@${branch}):\n${treeSummary.slice(0, 4500)}` : '',
          backupFileContextBlock ? `INSPECTED FILE CONTENTS:\n${backupFileContextBlock}` : '',
          retryNote ? `PREVIOUS ATTEMPT NOTE — FIX & COMPLETE:\n${retryNote}` : '',
          `ADMIN MESSAGE:\n${message || 'Review the request carefully and create safe exact fixes.'}`,
          attachedVisionCount > 0
            ? `(Note: Text backup mode active — ${attachedVisionCount} screenshot(s) were attached; rely carefully on the admin's message and inspected source files, and mention politely if visual confirmation is needed.)`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const response = await generateTextWithAiAndBackup({
          geminiAi: ai,
          buildGeminiParams: (model) => ({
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
                  inspectMoreFiles: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  changes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        path: { type: Type.STRING },
                        action: { type: Type.STRING, enum: ['patch', 'update', 'create'] },
                        reason: { type: Type.STRING },
                        edits: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              find: { type: Type.STRING },
                              replace: { type: Type.STRING },
                            },
                            required: ['find', 'replace'],
                          },
                        },
                        content: { type: Type.STRING },
                      },
                      required: ['path', 'action', 'reason'],
                    },
                  },
                },
                required: ['reply', 'commitMessage', 'changes'],
              },
              maxOutputTokens: 16384,
            },
          }),
          backupSystemInstruction: `${systemInstruction}\n\nReturn strictly valid JSON with shape: {"reply": string, "commitMessage": string, "inspectMoreFiles": string[], "changes": [{"path": string, "action": "patch"|"update"|"create", "reason": string, "edits": [{"find": string, "replace": string}], "content": string}]}. Output ONLY the JSON object (no markdown commentary outside JSON).`,
          backupUserPrompt: backupPromptText,
          jsonMode: true,
          maxTokens: 8192,
        });
        usedProvider = response.provider;
        usedModel = response.model || '';

        const parsed = extractJsonObject<{
          reply?: string;
          commitMessage?: string;
          inspectMoreFiles?: string[];
          changes?: RawAiChange[] | string;
        }>(response.text || '');

        if (!parsed) {
          if (attempt < 3) {
            retryNote =
              'Your previous output was NOT valid JSON. Reply with ONLY ONE strict JSON object containing {"reply", "commitMessage", "inspectMoreFiles", "changes"} — zero extra text outside JSON.';
            continue;
          }
          finalReply = String(response.text || 'সম্পন্ন হয়েছে।').slice(0, 2000);
          break;
        }

        finalReply = String(parsed.reply || 'সম্পন্ন হয়েছে।');
        finalCommitMessage = String(parsed.commitMessage || 'Apply safe AI update').slice(0, 140);

        let rawChanges: RawAiChange[] = [];
        if (Array.isArray(parsed.changes)) {
          rawChanges = parsed.changes;
        } else if (typeof parsed.changes === 'string') {
          try {
            const inner = JSON.parse(parsed.changes);
            if (Array.isArray(inner)) rawChanges = inner;
          } catch {
            // ignore
          }
        }
        const requestedMore = Array.isArray(parsed.inspectMoreFiles) ? parsed.inspectMoreFiles : [];

        // Collect any extra safe files requested via inspectMoreFiles OR targeted by patch/update without being loaded yet
        const uninspectedToLoad: string[] = [];
        if (token && repo && autoFetchedCount < MAX_AUTO_FETCH_TOTAL) {
          for (const candidate of [
            ...requestedMore,
            ...rawChanges
              .filter((c) => c.action === 'patch' || c.action === 'update')
              .map((c) => c.path),
          ]) {
            const safeCandidate = normalizeSafeFilePath(candidate);
            if (!safeCandidate || originalsMap.has(safeCandidate) || uninspectedToLoad.includes(safeCandidate)) {
              continue;
            }
            uninspectedToLoad.push(safeCandidate);
            if (uninspectedToLoad.length >= 4 || autoFetchedCount + uninspectedToLoad.length >= MAX_AUTO_FETCH_TOTAL) {
              break;
            }
          }
        }

        // If AI explicitly asked for more files (or had zero valid loaded targets yet), fetch them right now and continue seamlessly!
        if (attempt < 3 && uninspectedToLoad.length > 0 && (rawChanges.length === 0 || requestedMore.length > 0)) {
          const addedNames: string[] = [];
          for (const p of uninspectedToLoad) {
            try {
              const file = await fetchRepoFile(repo, branch, p, token);
              if (file.content.length <= MAX_FILE_CHARS_FOR_PROMPT) {
                originalsMap.set(file.path, file.content);
                fileContextBlock += `\n\n=== FILE: ${file.path} ===\n${file.content}\n=== END FILE ===`;
                inspectedFiles.push(file.path);
                addedNames.push(file.path);
                autoFetchedCount += 1;
              }
            } catch {
              // ignore missing file
            }
          }
          if (addedNames.length > 0) {
            retryNote = `Requested files loaded and added to INSPECTED FILE CONTENTS: ${addedNames.join(', ')}. Now apply the admin's FULL request directly with exact surgical patches and leave inspectMoreFiles empty.`;
            continue;
          }
        }
        const attemptSafe: typeof safeChanges = [];
        const attemptBlocked: string[] = [];

        for (const ch of rawChanges) {
          const cleanPath = normalizeSafeFilePath(ch.path);
          if (!cleanPath) {
            attemptBlocked.push(`Unsafe path skipped: ${ch.path}`);
            continue;
          }

          const orig = originalsMap.get(cleanPath);
          const requestedAction = ch.action === 'create' ? 'create' : ch.action === 'patch' ? 'patch' : 'update';

          let finalFileAction: 'update' | 'create' = requestedAction === 'create' ? 'create' : 'update';
          let candidateContent = '';

          if (requestedAction === 'patch') {
            if (!orig) {
              attemptBlocked.push(
                `Skipped ${cleanPath} (original file was not inspected, preventing unsafe overwrite).`
              );
              continue;
            }
            const applied = applySearchReplaceEdits(orig, Array.isArray(ch.edits) ? ch.edits : []);
            if (!applied.ok || !applied.content) {
              attemptBlocked.push(`Patch failed for ${cleanPath}: ${applied.error}`);
              continue;
            }
            candidateContent = applied.content;
            finalFileAction = 'update';
          } else if (requestedAction === 'update') {
            if (!orig) {
              attemptBlocked.push(
                `Skipped ${cleanPath} (original file was not inspected, preventing accidental overwrite).`
              );
              continue;
            }
            if (orig.length > 35_000) {
              attemptBlocked.push(
                `Blocked full-file rewrite of very large file ${cleanPath} (${orig.length} chars). Use action: "patch" with exact surgical find/replace edits so zero existing code is ever lost.`
              );
              continue;
            }
            candidateContent = String(ch.content || '');
            finalFileAction = 'update';
          } else {
            // create
            if (orig) {
              finalFileAction = 'update';
            }
            candidateContent = String(ch.content || '');
          }

          const check = await validateProposedFileChange(cleanPath, candidateContent, orig, finalFileAction);
          if (!check.safe) {
            attemptBlocked.push(`Safety check blocked ${cleanPath}: ${check.errors.join(' ')}`);
            continue;
          }

          const diff = buildCompactDiff(orig || '', candidateContent, finalFileAction === 'create');
          attemptSafe.push({
            path: cleanPath,
            action: finalFileAction,
            reason: String(ch.reason || '').slice(0, 320),
            content: candidateContent,
            warnings: check.warnings,
            added: diff.added,
            removed: diff.removed,
            diffPreview: diff.diffPreview,
            astChecked: Boolean(check.astChecked),
          });
        }

        safeChanges = attemptSafe;
        blockedNotes = attemptBlocked;

        // If valid safe changes are ready and nothing was blocked, finish immediately!
        if (attemptBlocked.length === 0 && safeChanges.length > 0) {
          break;
        }

        // If a patch/update referenced an uninspected real file, auto-fetch it from GitHub before retrying!
        if (attempt < 3 && uninspectedToLoad.length > 0 && attemptBlocked.some((b) => b.includes('was not inspected'))) {
          for (const p of uninspectedToLoad) {
            try {
              const file = await fetchRepoFile(repo, branch, p, token);
              if (file.content.length <= MAX_FILE_CHARS_FOR_PROMPT) {
                originalsMap.set(file.path, file.content);
                fileContextBlock += `\n\n=== FILE: ${file.path} ===\n${file.content}\n=== END FILE ===`;
                inspectedFiles.push(file.path);
                autoFetchedCount += 1;
              }
            } catch {
              // ignore missing file
            }
          }
        }

        // If the admin asked for a real code update (or attached screenshots) but Gemini returned empty changes,
        // automatically nudge Gemini to emit exact surgical patches so the GitHub Push button appears right away!
        const wantsCodeUpdate = isActionableUpdateRequest(message, attachedVisionCount);
        if (attempt < 2 && rawChanges.length === 0) {
          if (wantsCodeUpdate && originalsMap.size > 0) {
            retryNote =
              'CRITICAL: The admin asked for a real website update (NOT advice-only text). Return exact executable `changes` using `action: "patch"` (verbatim unique `find`/`replace` from INSPECTED FILE CONTENTS) or `action: "create"` right now so the GitHub Push button appears automatically in this single response.';
            continue;
          }
          break;
        }

        if (attemptBlocked.length === 0) {
          break;
        }

        // Otherwise retry so Gemini can self-correct the failed patch/syntax error (using newly fetched files too)
        retryNote = attemptBlocked.join('\n');
      }

      const replyText = [
        finalReply,
        rawImages.length > attachedVisionCount
          ? `\n\nℹ️ আপনি ${rawImages.length}টি ছবি পাঠিয়েছেন; এর মধ্যে প্রথম ${attachedVisionCount}টি ছবি সরাসরি বিশ্লেষণ করা হয়েছে। বাকিগুলো পরের মেসেজে পাঠাতে পারেন।`
          : '',
        blockedNotes.length > 0
          ? `\n\n⚠️ কোড সুরক্ষার জন্য বাদ দেওয়া হয়েছে:\n- ${blockedNotes.join('\n- ')}`
          : '',
      ]
        .filter(Boolean)
        .join('');

      return res.json({
        reply: replyText,
        inspectedFiles: Array.from(originalsMap.keys()),
        commitMessage: finalCommitMessage,
        changes: safeChanges,
        blockedChanges: blockedNotes,
        attachedVisionCount,
        totalImagesSent: rawImages.length,
        aiProvider: usedProvider,
        aiModel: usedModel,
        githubStatus: {
          tokenConfigured: Boolean(token),
          repo,
          branch,
          repoError,
          blockedCount: blockedNotes.length,
        },
      });
    } catch (err) {
      const formatted = formatAiEditorError(err);
      return res.status(formatted.status).json({ error: formatted.message });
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

      const check = await validateProposedFileChange(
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
      const putOnce = async (sha?: string) =>
        fetchGithubJson<{ content?: { sha?: string }; commit?: { html_url?: string } }>(
          `https://api.github.com/repos/${repo}/contents/${encodedPath}`,
          token,
          {
            method: 'PUT',
            body: JSON.stringify({
              message,
              branch,
              content: Buffer.from(newContent, 'utf8').toString('base64'),
              ...(sha ? { sha } : {}),
            }),
          }
        );

      let result: { content?: { sha?: string }; commit?: { html_url?: string } };
      try {
        result = await putOnce(existingSha);
      } catch (putErr) {
        const status = putErr instanceof GithubApiError ? putErr.status : 0;
        if (status === 409 || status === 422) {
          const fresh = await fetchRepoFile(repo, branch, filePath, token);
          result = await putOnce(fresh.sha);
        } else {
          throw putErr;
        }
      }

      return res.json({
        ok: true,
        newSha: result.content?.sha || '',
        commitUrl: result.commit?.html_url || `https://github.com/${repo}/commits/${encodeURIComponent(branch)}`,
        validation: check,
      });
    } catch (err) {
      const formatted = formatGithubError(err, normalizeRepo(req.body?.repo), normalizeBranch(req.body?.branch));
      return res.status(formatted.status).json({ error: formatted.message });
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

      const checks = await Promise.all(
        rawChanges.map(async (ch: any) => {
          const cleanPath = normalizeSafeFilePath(ch?.path);
          const content = String(ch?.content ?? '');
          const action: 'update' | 'create' = ch?.action === 'create' ? 'create' : 'update';
          if (!cleanPath) {
            return { ok: false as const, errors: [`Blocked unsafe path: ${ch?.path}`] };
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
          const check = await validateProposedFileChange(cleanPath, content, originalContent, action);
          if (!check.safe) {
            return { ok: false as const, errors: check.errors };
          }
          return { ok: true as const, path: cleanPath, content };
        })
      );

      for (const r of checks) {
        if (r.ok) {
          validated.push({ path: r.path, content: r.content });
        } else {
          validationErrors.push(...r.errors);
        }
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
        parentCommitSha: commit.parentCommitSha,
        commitUrl: commit.commitUrl,
      });
    } catch (err) {
      const formatted = formatGithubError(err, normalizeRepo(req.body?.repo), normalizeBranch(req.body?.branch));
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Safe non-destructive 1-click Undo / Rollback (restores exact previous healthy GitHub tree!)
  app.post('/api/admin/github/revert', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const repo = normalizeRepo(req.body?.repo);
      const branch = normalizeBranch(req.body?.branch);
      const targetCommitSha = String(req.body?.targetCommitSha || '').trim();

      if (!token) return res.status(400).json({ error: 'GITHUB_TOKEN is missing.' });
      if (!repo) return res.status(400).json({ error: 'GITHUB_REPO is missing or invalid.' });
      if (!/^[a-f0-9]{7,40}$/i.test(targetCommitSha)) {
        return res.status(400).json({ error: 'Valid previous commit SHA is required to rollback.' });
      }

      const reverted = await revertGithubToCommit(repo, branch, targetCommitSha, token);
      return res.json({
        ok: true,
        commitSha: reverted.commitSha,
        commitUrl: reverted.commitUrl,
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub rollback failed.' });
    }
  });

  // Preserve existing /api/ai-editor endpoint
  app.post('/api/ai-editor', requireAdminMiddleware, async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!hasAnyAiKey()) {
        return res.status(500).json({ error: 'GEMINI_API_KEY (or free backup GROQ_API_KEY / OPENROUTER_API_KEY) is missing in environment variables.' });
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

      const ai = apiKey ? createGeminiClient(apiKey) : null;
      const response = await generateTextWithAiAndBackup({
        geminiAi: ai,
        buildGeminiParams: (model) => ({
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
        }),
        backupSystemInstruction: `${String(systemInstruction || '')}\n\nReturn strictly valid JSON with keys: reply, actionType (one of ${JSON.stringify(Array.isArray(actionTypes) && actionTypes.length > 0 ? actionTypes.map(String) : ['none'])}), summary, settingsPatchJson, productPatchJson, entityPatchJson.`,
        backupUserPrompt: fullPrompt,
        jsonMode: true,
        maxTokens: 4096,
      });

      const rawJson = (response.text || '').trim();
      if (!rawJson) {
        return res.status(502).json({ error: 'AI returned an empty response.' });
      }

      return res.json({ rawJson, provider: response.provider });
    } catch (err: unknown) {
      const formatted = formatAiEditorError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });
}
