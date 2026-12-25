import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import type { Product, ProductBnTranslation, SupportedTranslationLang } from '../src/types.ts';

const inFlightTranslations = new Map<string, Promise<ProductBnTranslation | null>>();

// Global serialized queue so external translation APIs never receive burst traffic (avoids 429)
let translationQueueTail: Promise<void> = Promise.resolve();
let lastExternalCallAt = 0;

async function runSerializedExternal<T>(fn: () => Promise<T>, minGapMs = 180): Promise<T> {
  const prev = translationQueueTail;
  let release!: () => void;
  translationQueueTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    const waitMs = Math.max(0, lastExternalCallAt + minGapMs - Date.now());
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    lastExternalCallAt = Date.now();
    return await fn();
  } finally {
    release();
  }
}

export function isMostlyBengali(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  const bnMatches = clean.match(/[\u0980-\u09FF]/g);
  const letterMatches = clean.match(/[A-Za-z\u0980-\u09FF\u0600-\u06FF]/g);
  if (!letterMatches || letterMatches.length === 0) return true;
  const bnCount = bnMatches ? bnMatches.length : 0;
  return bnCount / letterMatches.length >= 0.45;
}

export function isMostlyArabic(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  const arMatches = clean.match(/[\u0600-\u06FF]/g);
  const letterMatches = clean.match(/[A-Za-z\u0980-\u09FF\u0600-\u06FF]/g);
  if (!letterMatches || letterMatches.length === 0) return true;
  const arCount = arMatches ? arMatches.length : 0;
  return arCount / letterMatches.length >= 0.45;
}

export function isMostlyLatin(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  const latinMatches = clean.match(/[A-Za-z\u00C0-\u024F]/g);
  const letterMatches = clean.match(/[A-Za-z\u00C0-\u024F\u0980-\u09FF\u0600-\u06FF]/g);
  if (!letterMatches || letterMatches.length === 0) return true;
  const latinCount = latinMatches ? latinMatches.length : 0;
  return latinCount / letterMatches.length >= 0.5;
}

export function detectProductSourceLang(product: Product): 'bn' | 'ar' | 'en' {
  const sample = `${product.name || ''} ${product.short_description || ''} ${(product.full_description || '').slice(0, 300)}`.trim();
  if (!sample) return 'en';
  if (isMostlyBengali(sample) && /[\u0980-\u09FF]/.test(sample)) return 'bn';
  if (isMostlyArabic(sample) && /[\u0600-\u06FF]/.test(sample)) return 'ar';
  return 'en';
}

function isTextAlreadyInLang(text: string, targetLang: SupportedTranslationLang): boolean {
  const clean = text.trim();
  if (!clean) return true;
  // Numbers/punctuation only don't need translation
  if (!/[A-Za-z\u00C0-\u024F\u0980-\u09FF\u0600-\u06FF]/.test(clean)) return true;
  if (targetLang === 'bn') return isMostlyBengali(clean);
  if (targetLang === 'ar') return isMostlyArabic(clean);
  if (targetLang === 'en') {
    // Only consider text already English if it has no Bengali/Arabic scripts
    return !/[\u0980-\u09FF\u0600-\u06FF]/.test(clean) && isMostlyLatin(clean);
  }
  // For 'es', only skip if no non-Latin letters AND source doesn't look English? Better to translate whenever source is English/Bengali/Arabic
  return false;
}

export function computeProductTranslationHash(product: Pick<
  Product,
  | 'name'
  | 'subcategory'
  | 'collection_tag'
  | 'short_description'
  | 'full_description'
  | 'highlights'
  | 'tax_info'
  | 'package_contents'
  | 'included_accessories'
  | 'shipping_info'
  | 'return_policy'
  | 'specs'
  | 'colors'
  | 'variations'
>): string {
  const payload = JSON.stringify({
    name: product.name || '',
    subcategory: product.subcategory || '',
    collection_tag: product.collection_tag || '',
    short_description: product.short_description || '',
    full_description: product.full_description || '',
    highlights: product.highlights || [],
    tax_info: product.tax_info || '',
    package_contents: product.package_contents || '',
    included_accessories: product.included_accessories || '',
    shipping_info: product.shipping_info || '',
    return_policy: product.return_policy || '',
    specs: product.specs || {},
    colors: (product.colors || []).map((c) => c.name || ''),
    variations: (product.variations || []).map((v) => v.variant_name || v.model_name || ''),
  });
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

function getConfiguredGeminiApiKey(): string {
  const raw = (process.env.GEMINI_API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') return '';
  return raw;
}

function protectBrandText(input: string): { masked: string; restore: (out: string) => string } {
  const tokens: Array<{ placeholder: string; value: string }> = [
    { placeholder: 'SNRH_BRAND_TAG', value: 'SHOPNEXA MERIDIAN STORE' },
  ];
  const masked = input.replace(/Shopnexa\s*Meridian\s*Store|SHOPNEXA\s*ROBI\s*HUB/gi, 'SNRH_BRAND_TAG');
  return {
    masked,
    restore: (out: string) => {
      let res = out;
      for (const tok of tokens) {
        res = res.replace(new RegExp(tok.placeholder, 'gi'), tok.value);
      }
      return res;
    },
  };
}

function splitTextIntoChunks(text: string, maxChars = 450): string[] {
  if (text.length <= maxChars) return [text];
  const lines = text.split('\n');
  const chunks: string[] = [];
  let current = '';
  for (const line of lines) {
    if (line.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      const sentences = line.match(/[^.!?]+[.!?]*\s*/g) || [line];
      let sub = '';
      for (const s of sentences) {
        if ((sub + s).length > maxChars && sub) {
          chunks.push(sub);
          sub = s;
        } else {
          sub += s;
        }
      }
      if (sub) chunks.push(sub);
    } else if ((current ? `${current}\n${line}` : line).length > maxChars) {
      chunks.push(current);
      current = line;
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

let googleRateLimitedUntil = 0;

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 8000
): Promise<{ ok: boolean; status: number; data: any | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function detectTextSourceScript(text: string, fallback: 'bn' | 'ar' | 'en' = 'en'): 'bn' | 'ar' | 'en' | 'auto' {
  const clean = text.trim();
  if (!clean) return fallback;
  if (/[\u0980-\u09FF]/.test(clean) && isMostlyBengali(clean)) return 'bn';
  if (/[\u0600-\u06FF]/.test(clean) && isMostlyArabic(clean)) return 'ar';
  if (!/[\u0980-\u09FF\u0600-\u06FF]/.test(clean) && isMostlyLatin(clean)) return 'en';
  return fallback || 'auto';
}

async function translateViaClients5(
  text: string,
  targetLang: SupportedTranslationLang,
  sl: string = 'auto'
): Promise<string | null> {
  if (Date.now() < googleRateLimitedUntil) return null;
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sl}&tl=${targetLang}&q=${encodeURIComponent(text)}`;
  const res = await fetchJsonWithTimeout(url);
  if (res.status === 429 || res.status === 403) {
    googleRateLimitedUntil = Date.now() + 60_000;
    return null;
  }
  const json = res.data;
  if (!json) return null;
  if (Array.isArray(json)) {
    if (typeof json[0] === 'string' && json[0].trim()) {
      return json[0];
    }
    if (Array.isArray(json[0]) && typeof json[0][0] === 'string' && json[0][0].trim()) {
      return json
        .map((row: any) => (Array.isArray(row) && typeof row[0] === 'string' ? row[0] : ''))
        .join('');
    }
  }
  return null;
}

async function translateViaGtx(
  text: string,
  targetLang: SupportedTranslationLang,
  sl: string = 'auto'
): Promise<string | null> {
  if (Date.now() < googleRateLimitedUntil) return null;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetchJsonWithTimeout(url);
  if (res.status === 429 || res.status === 403) {
    googleRateLimitedUntil = Date.now() + 60_000;
    return null;
  }
  const json = res.data;
  if (Array.isArray(json?.[0])) {
    const joined = json[0]
      .map((seg: any) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
      .join('');
    if (joined.trim()) return joined;
  }
  return null;
}

function getMyMemoryContactEmail(): string {
  const raw = (process.env.BREVO_FROM || process.env.SMTP_FROM || 'shopnexamarketplace@gmail.com').trim();
  const match = raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return match ? match[0] : 'shopnexamarketplace@gmail.com';
}

async function translateSingleViaMyMemory(
  chunk: string,
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<string | null> {
  if (!chunk.trim() || chunk.length > 460 || sourceHint === targetLang) return null;
  const de = encodeURIComponent(getMyMemoryContactEmail());
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${sourceHint}|${targetLang}&de=${de}`;
  const res = await fetchJsonWithTimeout(url);
  const json = res.data;
  if (!json || json?.quotaFinished) return null;
  const translated = json?.responseData?.translatedText;
  if (
    typeof translated === 'string' &&
    translated.trim() &&
    !/QUERY LENGTH LIMIT|MYMEMORY WARNING|INVALID LANGUAGE PAIR|PLEASE SELECT TWO DISTINCT LANGUAGES/i.test(translated)
  ) {
    return translated;
  }
  return null;
}

async function translateViaMyMemory(
  text: string,
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<string | null> {
  if (!text.trim() || sourceHint === targetLang) return null;
  if (text.length <= 420) {
    return translateSingleViaMyMemory(text, targetLang, sourceHint);
  }
  const subChunks = splitTextIntoChunks(text, 420);
  const translatedParts: string[] = [];
  for (const part of subChunks) {
    const piece = await translateSingleViaMyMemory(part, targetLang, sourceHint);
    if (!piece) return null;
    translatedParts.push(piece);
  }
  return translatedParts.join('\n');
}

function isResultValidForTargetLang(output: string, targetLang: SupportedTranslationLang, inputText = ''): boolean {
  if (!output.trim()) return false;
  if (targetLang === 'bn') return /[\u0980-\u09FF]/.test(output) || isMostlyBengali(output);
  if (targetLang === 'ar') return /[\u0600-\u06FF]/.test(output) || isMostlyArabic(output);
  if (targetLang === 'en') return isMostlyLatin(output) && !/[\u0980-\u09FF\u0600-\u06FF]/.test(output);
  // Spanish ('es'): must be Latin AND must not echo a multi-word English sentence verbatim
  if (!isMostlyLatin(output) || /[\u0980-\u09FF\u0600-\u06FF]/.test(output)) return false;
  const cleanIn = inputText.replace(/\[\s*#?\s*\d+\s*\]/g, '').trim().toLowerCase();
  const cleanOut = output.replace(/\[\s*#?\s*\d+\s*\]/g, '').trim().toLowerCase();
  const alphaWords = cleanIn.match(/[a-z]{3,}/g) || [];
  if (alphaWords.length >= 3 && cleanIn === cleanOut) {
    return false;
  }
  return true;
}

async function translateChunkWithProviders(
  text: string,
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<{ text: string; translatedOk: boolean }> {
  const clean = text.trim();
  if (!clean || (targetLang !== 'es' && isTextAlreadyInLang(clean, targetLang))) {
    return { text, translatedOk: true };
  }

  const detected = detectTextSourceScript(clean, sourceHint);
  const effectiveSl = detected !== targetLang ? detected : 'auto';
  const myMemSource: 'bn' | 'ar' | 'en' = detected === 'bn' || detected === 'ar' || detected === 'en' ? detected : sourceHint;
  const { masked, restore } = protectBrandText(text);

  return runSerializedExternal(async () => {
    const attempts = [
      () => translateViaClients5(masked, targetLang, effectiveSl),
      () => translateViaGtx(masked, targetLang, effectiveSl),
      () => translateViaClients5(masked, targetLang, 'auto'),
      () => translateViaMyMemory(masked, targetLang, myMemSource),
    ];
    for (const run of attempts) {
      const result = await run();
      if (result && result.trim()) {
        const restored = restore(result);
        if (isResultValidForTargetLang(restored, targetLang, text)) {
          return { text: restored, translatedOk: true };
        }
      }
    }
    return { text, translatedOk: false };
  }, 180);
}

async function translateTextResilient(
  text: string,
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<{ text: string; translatedOk: boolean }> {
  const raw = String(text || '');
  if (!raw.trim()) return { text: raw, translatedOk: true };
  if (targetLang !== 'es' && isTextAlreadyInLang(raw, targetLang)) {
    return { text: raw, translatedOk: true };
  }

  const chunks = splitTextIntoChunks(raw, 1150);
  const translatedChunks: string[] = [];
  let allOk = true;
  for (const chunk of chunks) {
    const res = await translateChunkWithProviders(chunk, targetLang, sourceHint);
    if (!res.translatedOk) allOk = false;
    translatedChunks.push(res.text);
  }
  return { text: translatedChunks.join('\n'), translatedOk: allOk };
}

async function translateShortItemsBatch(
  items: string[],
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<{ values: string[]; allOk: boolean }> {
  if (items.length === 0) return { values: [], allOk: true };

  const out = [...items];
  const pendingIndices: number[] = [];
  for (let i = 0; i < items.length; i++) {
    const val = (items[i] || '').trim();
    if (!val) continue;
    if (targetLang !== 'es' && isTextAlreadyInLang(val, targetLang)) continue;
    pendingIndices.push(i);
  }
  if (pendingIndices.length === 0) return { values: out, allOk: true };

  let allOk = true;
  let group: number[] = [];
  let groupLen = 0;

  const flushGroup = async (idxs: number[]) => {
    if (idxs.length === 0) return;
    if (idxs.length === 1) {
      const res = await translateTextResilient(items[idxs[0]], targetLang, sourceHint);
      out[idxs[0]] = res.text;
      if (!res.translatedOk) allOk = false;
      return;
    }

    const packed = idxs.map((idx, pos) => `[#${pos}] ${items[idx].replace(/\r?\n+/g, ' ')}`).join('\n');
    const res = await translateChunkWithProviders(packed, targetLang, sourceHint);
    if (res.translatedOk) {
      const lines = res.text.split(/\r?\n/);
      const parsedMap = new Map<number, string>();
      const normalizeDigits = (s: string) =>
        s
          .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
          .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      for (const line of lines) {
        const m = line.match(/^[\[\(【]?\s*#?\s*([0-9০-৯٠-٩]+)\s*[\]\)】:.]\s*(.*)$/);
        if (m) {
          parsedMap.set(Number(normalizeDigits(m[1])), m[2].trim());
        }
      }
      if (parsedMap.size === idxs.length) {
        for (let pos = 0; pos < idxs.length; pos++) {
          const val = parsedMap.get(pos);
          if (val) out[idxs[pos]] = val;
        }
        return;
      }
    }

    for (const idx of idxs) {
      const single = await translateTextResilient(items[idx], targetLang, sourceHint);
      out[idx] = single.text;
      if (!single.translatedOk) allOk = false;
    }
  };

  for (const idx of pendingIndices) {
    const lineEst = items[idx].length + 10;
    if (group.length > 0 && groupLen + lineEst > 1100) {
      await flushGroup(group);
      group = [];
      groupLen = 0;
    }
    group.push(idx);
    groupLen += lineEst;
  }
  await flushGroup(group);

  return { values: out, allOk };
}

const LANG_LABEL_MAP: Record<SupportedTranslationLang, string> = {
  bn: 'Bengali (বাংলা)',
  en: 'English',
  ar: 'Arabic (العربية)',
  es: 'Spanish (Español)',
};

async function translateProductViaGemini(
  product: Product,
  targetLang: SupportedTranslationLang
): Promise<ProductBnTranslation | null> {
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const specsEntries = Object.entries(product.specs || {}).map(([key, value]) => ({
      key,
      value: String(value),
    }));

    const sourceData = {
      name: product.name || '',
      subcategory: product.subcategory || '',
      collection_tag: product.collection_tag || '',
      short_description: product.short_description || '',
      full_description: product.full_description || '',
      highlights: product.highlights || [],
      tax_info: product.tax_info || '',
      package_contents: product.package_contents || '',
      included_accessories: product.included_accessories || '',
      shipping_info: product.shipping_info || '',
      return_policy: product.return_policy || '',
      color_names: (product.colors || []).map((c) => c.name || ''),
      variation_names: (product.variations || []).map((v) => v.variant_name || v.model_name || ''),
      specs: specsEntries,
    };

    const targetLabel = LANG_LABEL_MAP[targetLang];
    let text = '';
    let lastTranslateErr: unknown = null;
    for (const model of ['gemini-3.5-flash-lite', 'gemini-helium'] as const) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: `Translate the following e-commerce product details accurately and naturally into ${targetLabel}.
Rules:
1. Keep brand names (like SHOPNEXA MERIDIAN STORE, Intel, Windows, Apple, Samsung, LNGXO), model codes, and technical measurements (like 32GB RAM, 2TB SSD, UPF50+, 14.1-inch) clear and recognizable in ${targetLabel}.
2. Preserve line breaks and bullet structure in full_description and highlights.
3. If a field is empty string or empty array, keep it empty. Preserve color_names and variation_names array lengths in the exact same order.
4. Translate both keys and values inside specs.

Product JSON:
${JSON.stringify(sourceData)}`,
          config: {
            systemInstruction: `You are a professional e-commerce localization translator for SHOPNEXA MERIDIAN STORE. Translate accurately into ${targetLabel} and output valid JSON matching the exact schema.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                subcategory: { type: Type.STRING },
                collection_tag: { type: Type.STRING },
                short_description: { type: Type.STRING },
                full_description: { type: Type.STRING },
                highlights: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                tax_info: { type: Type.STRING },
                package_contents: { type: Type.STRING },
                included_accessories: { type: Type.STRING },
                shipping_info: { type: Type.STRING },
                return_policy: { type: Type.STRING },
                color_names: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                variation_names: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                specs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      key: { type: Type.STRING },
                      value: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        });
        text = (response.text || '').trim();
        if (text) break;
      } catch (err) {
        lastTranslateErr = err;
      }
    }
    if (!text && lastTranslateErr) throw lastTranslateErr;
    if (!text) return null;
    const parsed = JSON.parse(text) as any;
    const specsObj: Record<string, string> = {};
    if (Array.isArray(parsed.specs)) {
      for (const entry of parsed.specs) {
        if (entry?.key && typeof entry.value === 'string') {
          specsObj[String(entry.key).trim()] = String(entry.value).trim();
        }
      }
    }

    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : product.name,
      subcategory: typeof parsed.subcategory === 'string' ? parsed.subcategory.trim() : product.subcategory,
      collection_tag: typeof parsed.collection_tag === 'string' ? parsed.collection_tag.trim() : product.collection_tag,
      short_description:
        typeof parsed.short_description === 'string' ? parsed.short_description.trim() : product.short_description,
      full_description:
        typeof parsed.full_description === 'string' ? parsed.full_description.trim() : product.full_description,
      highlights: Array.isArray(parsed.highlights)
        ? parsed.highlights.map((h: any) => String(h || '').trim()).filter(Boolean)
        : product.highlights,
      tax_info: typeof parsed.tax_info === 'string' ? parsed.tax_info.trim() : product.tax_info,
      package_contents:
        typeof parsed.package_contents === 'string' ? parsed.package_contents.trim() : product.package_contents,
      included_accessories:
        typeof parsed.included_accessories === 'string'
          ? parsed.included_accessories.trim()
          : product.included_accessories,
      shipping_info: typeof parsed.shipping_info === 'string' ? parsed.shipping_info.trim() : product.shipping_info,
      return_policy: typeof parsed.return_policy === 'string' ? parsed.return_policy.trim() : product.return_policy,
      color_names: Array.isArray(parsed.color_names)
        ? parsed.color_names.map((n: any, idx: number) => String(n || '').trim() || product.colors[idx]?.name || '')
        : undefined,
      variation_names: Array.isArray(parsed.variation_names)
        ? parsed.variation_names.map(
            (n: any, idx: number) =>
              String(n || '').trim() || product.variations[idx]?.variant_name || product.variations[idx]?.model_name || ''
          )
        : undefined,
      specs: specsObj,
      source_hash: computeProductTranslationHash(product),
      updated_at: new Date().toISOString(),
    };
  } catch (err) {
    console.warn(`[Translate:${targetLang}] Gemini fallback triggered:`, err instanceof Error ? err.message : err);
    return null;
  }
}

function buildIdentityTranslation(product: Product): ProductBnTranslation {
  return {
    name: product.name || '',
    subcategory: product.subcategory || '',
    collection_tag: product.collection_tag || '',
    short_description: product.short_description || '',
    full_description: product.full_description || '',
    highlights: [...(product.highlights || [])],
    tax_info: product.tax_info || '',
    package_contents: product.package_contents || '',
    included_accessories: product.included_accessories || '',
    shipping_info: product.shipping_info || '',
    return_policy: product.return_policy || '',
    specs: { ...(product.specs || {}) },
    color_names: (product.colors || []).map((c) => c.name || ''),
    variation_names: (product.variations || []).map((v) => v.variant_name || v.model_name || ''),
    source_hash: computeProductTranslationHash(product),
    updated_at: new Date().toISOString(),
  };
}

async function translateProductViaFallbackProviders(
  product: Product,
  targetLang: SupportedTranslationLang
): Promise<ProductBnTranslation> {
  const sourceHint = detectProductSourceLang(product);
  const shortFields = [
    product.name || '',
    product.subcategory || '',
    product.collection_tag || '',
    product.tax_info || '',
    product.package_contents || '',
    product.included_accessories || '',
    product.shipping_info || '',
    product.return_policy || '',
  ];
  const highlights = product.highlights || [];
  const colorSource = (product.colors || []).map((c) => c.name || '');
  const variationSource = (product.variations || []).map((v) => v.variant_name || v.model_name || '');
  const specEntries = Object.entries(product.specs || {});
  const specKeys = specEntries.map(([k]) => k);
  const specVals = specEntries.map(([, v]) => String(v));

  const combinedShort = [
    ...shortFields,
    ...highlights,
    ...colorSource,
    ...variationSource,
    ...specKeys,
    ...specVals,
  ];
  const combinedRes = await translateShortItemsBatch(combinedShort, targetLang, sourceHint);

  let offset = 0;
  const takeSlice = (len: number) => {
    const slice = combinedRes.values.slice(offset, offset + len);
    offset += len;
    return slice;
  };
  const shortVals = takeSlice(shortFields.length);
  const highlightVals = takeSlice(highlights.length);
  const colorVals = takeSlice(colorSource.length);
  const variationVals = takeSlice(variationSource.length);
  const specKeyVals = takeSlice(specKeys.length);
  const specValVals = takeSlice(specVals.length);

  const shortDescRes = await translateTextResilient(product.short_description || '', targetLang, sourceHint);
  const fullDescRes = await translateTextResilient(product.full_description || '', targetLang, sourceHint);

  const specs: Record<string, string> = {};
  for (let i = 0; i < specEntries.length; i++) {
    const tk = (specKeyVals[i] || specEntries[i][0]).trim();
    const tv = (specValVals[i] || String(specEntries[i][1])).trim();
    specs[tk] = tv;
  }

  const allSucceeded = combinedRes.allOk && shortDescRes.translatedOk && fullDescRes.translatedOk;

  return {
    name: shortVals[0]?.trim() || product.name,
    subcategory: (shortVals[1] || '').trim(),
    collection_tag: (shortVals[2] || '').trim(),
    short_description: shortDescRes.text.trim(),
    full_description: fullDescRes.text.trim(),
    highlights: highlightVals.map((h) => h.trim()).filter(Boolean),
    tax_info: (shortVals[3] || '').trim(),
    package_contents: (shortVals[4] || '').trim(),
    included_accessories: (shortVals[5] || '').trim(),
    shipping_info: (shortVals[6] || '').trim(),
    return_policy: (shortVals[7] || '').trim(),
    color_names: colorVals.map((n, idx) => n.trim() || colorSource[idx] || ''),
    variation_names: variationVals.map((n, idx) => n.trim() || variationSource[idx] || ''),
    specs,
    source_hash: allSucceeded ? computeProductTranslationHash(product) : 'retry_pending',
    updated_at: new Date().toISOString(),
  };
}

function areAllProductFieldsInLang(product: Product, targetLang: SupportedTranslationLang): boolean {
  const stringsToCheck: string[] = [
    product.name || '',
    product.subcategory || '',
    product.collection_tag || '',
    product.short_description || '',
    product.full_description || '',
    product.tax_info || '',
    product.package_contents || '',
    product.included_accessories || '',
    product.shipping_info || '',
    product.return_policy || '',
    ...(product.highlights || []),
    ...(product.colors || []).map((c) => c.name || ''),
    ...(product.variations || []).map((v) => v.variant_name || v.model_name || ''),
    ...Object.entries(product.specs || {}).flatMap(([k, v]) => [k, String(v)]),
  ];
  return stringsToCheck.every((s) => isTextAlreadyInLang(s, targetLang));
}

export async function translateProductFieldsToLang(
  product: Product,
  targetLang: SupportedTranslationLang
): Promise<ProductBnTranslation> {
  const sourceLang = detectProductSourceLang(product);
  if (targetLang === sourceLang && areAllProductFieldsInLang(product, targetLang)) {
    return buildIdentityTranslation(product);
  }
  const geminiResult = await translateProductViaGemini(product, targetLang);
  if (geminiResult) return geminiResult;
  return translateProductViaFallbackProviders(product, targetLang);
}

export async function translateProductFieldsToBn(product: Product): Promise<ProductBnTranslation> {
  return translateProductFieldsToLang(product, 'bn');
}

export function needsLangTranslationRefresh(product: Product, targetLang: SupportedTranslationLang): boolean {
  const current = product.translations?.[targetLang] || (targetLang === 'bn' ? product.bn_translation : null);
  if (!current) return true;
  if (current.manual) return false;
  const expectedHash = computeProductTranslationHash(product);
  if (current.source_hash !== expectedHash) return true;

  if (targetLang === 'es') {
    const words = (product.name || '').trim().match(/[A-Za-z]{3,}/g) || [];
    if (words.length >= 3 && (current.name || '').trim().toLowerCase() === (product.name || '').trim().toLowerCase()) {
      return true;
    }
  }

  if (targetLang === 'bn' || targetLang === 'ar' || targetLang === 'en') {
    if (product.name && !isTextAlreadyInLang(product.name, targetLang) && (!current.name || !isTextAlreadyInLang(current.name, targetLang))) {
      return true;
    }
    if (
      product.short_description &&
      !isTextAlreadyInLang(product.short_description, targetLang) &&
      (!current.short_description || !isTextAlreadyInLang(current.short_description, targetLang))
    ) {
      return true;
    }
    if (
      product.full_description &&
      !isTextAlreadyInLang(product.full_description, targetLang) &&
      (!current.full_description || !isTextAlreadyInLang(current.full_description, targetLang))
    ) {
      return true;
    }
    const colors = product.colors || [];
    const trColors = current.color_names || [];
    for (let i = 0; i < colors.length; i++) {
      const src = colors[i]?.name || '';
      const dst = trColors[i] || '';
      if (src && !isTextAlreadyInLang(src, targetLang) && (!dst || !isTextAlreadyInLang(dst, targetLang))) {
        return true;
      }
    }
    const vars = product.variations || [];
    const trVars = current.variation_names || [];
    for (let i = 0; i < vars.length; i++) {
      const src = vars[i]?.variant_name || vars[i]?.model_name || '';
      const dst = trVars[i] || '';
      if (src && !isTextAlreadyInLang(src, targetLang) && (!dst || !isTextAlreadyInLang(dst, targetLang))) {
        return true;
      }
    }
  }
  return false;
}

export function needsBnTranslationRefresh(product: Product): boolean {
  return needsLangTranslationRefresh(product, 'bn');
}

export async function ensureProductTranslationForLang(
  product: Product,
  targetLang: SupportedTranslationLang,
  saveFn: (productId: number, lang: SupportedTranslationLang, translation: ProductBnTranslation) => void
): Promise<ProductBnTranslation | null> {
  if (!needsLangTranslationRefresh(product, targetLang)) {
    return product.translations?.[targetLang] || (targetLang === 'bn' ? product.bn_translation : null) || null;
  }
  const flightKey = `${product.id}:${targetLang}`;
  const existingPromise = inFlightTranslations.get(flightKey);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    try {
      const translated = await translateProductFieldsToLang(product, targetLang);
      const completelyUntranslated =
        translated.source_hash === 'retry_pending' &&
        (translated.name || '').trim() === (product.name || '').trim() &&
        (translated.short_description || '').trim() === (product.short_description || '').trim() &&
        (targetLang === 'es' || !isTextAlreadyInLang(product.name || '', targetLang));
      if (!completelyUntranslated) {
        saveFn(product.id, targetLang, translated);
      }
      return translated;
    } catch (err) {
      console.error(`[Translate:${targetLang}] Failed for product #${product.id}:`, err);
      return null;
    } finally {
      inFlightTranslations.delete(flightKey);
    }
  })();

  inFlightTranslations.set(flightKey, task);
  return task;
}

export async function ensureSingleProductBnTranslation(
  product: Product,
  saveFn: (productId: number, translation: ProductBnTranslation) => void
): Promise<ProductBnTranslation | null> {
  return ensureProductTranslationForLang(product, 'bn', (pid, _lang, tr) => saveFn(pid, tr));
}
