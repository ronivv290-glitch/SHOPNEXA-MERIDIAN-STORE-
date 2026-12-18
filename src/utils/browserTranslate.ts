import type { Product, ProductBnTranslation, SupportedTranslationLang } from '../types.ts';

const CLIENT_TR_CACHE_KEY = 'shopnexa_client_tr_cache_v1';
const inFlightBrowserTranslations = new Map<string, Promise<ProductBnTranslation | null>>();

function isMostlyBengali(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  const bn = clean.match(/[\u0980-\u09FF]/g)?.length || 0;
  const letters = clean.match(/[A-Za-z\u0980-\u09FF\u0600-\u06FF]/g)?.length || 0;
  return letters === 0 || bn / letters >= 0.45;
}

function isMostlyArabic(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  const ar = clean.match(/[\u0600-\u06FF]/g)?.length || 0;
  const letters = clean.match(/[A-Za-z\u0980-\u09FF\u0600-\u06FF]/g)?.length || 0;
  return letters === 0 || ar / letters >= 0.45;
}

function isMostlyLatin(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  const latin = clean.match(/[A-Za-z\u00C0-\u024F]/g)?.length || 0;
  const letters = clean.match(/[A-Za-z\u00C0-\u024F\u0980-\u09FF\u0600-\u06FF]/g)?.length || 0;
  return letters === 0 || latin / letters >= 0.5;
}

function isAlreadyInTargetScript(text: string, targetLang: SupportedTranslationLang): boolean {
  const clean = text.trim();
  if (!clean) return true;
  if (!/[A-Za-z\u00C0-\u024F\u0980-\u09FF\u0600-\u06FF]/.test(clean)) return true;
  if (targetLang === 'bn') return isMostlyBengali(clean);
  if (targetLang === 'ar') return isMostlyArabic(clean);
  if (targetLang === 'en') return !/[\u0980-\u09FF\u0600-\u06FF]/.test(clean) && isMostlyLatin(clean);
  return false;
}

function detectSourceHint(text: string, fallback: 'bn' | 'ar' | 'en' = 'en'): 'bn' | 'ar' | 'en' {
  const clean = text.trim();
  if (!clean) return fallback;
  if (/[\u0980-\u09FF]/.test(clean) && isMostlyBengali(clean)) return 'bn';
  if (/[\u0600-\u06FF]/.test(clean) && isMostlyArabic(clean)) return 'ar';
  return 'en';
}

function isValidOutput(output: string, targetLang: SupportedTranslationLang, inputText = ''): boolean {
  if (!output.trim()) return false;
  if (targetLang === 'bn') return /[\u0980-\u09FF]/.test(output) || isMostlyBengali(output);
  if (targetLang === 'ar') return /[\u0600-\u06FF]/.test(output) || isMostlyArabic(output);
  if (targetLang === 'en') return isMostlyLatin(output) && !/[\u0980-\u09FF\u0600-\u06FF]/.test(output);
  if (!isMostlyLatin(output) || /[\u0980-\u09FF\u0600-\u06FF]/.test(output)) return false;
  const cleanIn = inputText.replace(/\[\s*#?\s*\d+\s*\]/g, '').trim().toLowerCase();
  const cleanOut = output.replace(/\[\s*#?\s*\d+\s*\]/g, '').trim().toLowerCase();
  const alphaWords = cleanIn.match(/[a-z]{3,}/g) || [];
  if (alphaWords.length >= 3 && cleanIn === cleanOut) return false;
  return true;
}

function splitChunks(text: string, maxChars: number): string[] {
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

function protectBrand(input: string): { masked: string; restore: (s: string) => string } {
  return {
    masked: input.replace(/Shopnexa\s*Meridian\s*Store|SHOPNEXA\s*ROBI\s*HUB/gi, 'SNRH_BRAND_TAG'),
    restore: (s: string) => s.replace(/SNRH_BRAND_TAG/gi, 'SHOPNEXA MERIDIAN STORE'),
  };
}

async function fetchJsonCors(url: string, timeoutMs = 8000): Promise<any | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function browserViaClients5(text: string, targetLang: SupportedTranslationLang, sl: string): Promise<string | null> {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sl}&tl=${targetLang}&q=${encodeURIComponent(text)}`;
  const json = await fetchJsonCors(url);
  if (!json) return null;
  if (Array.isArray(json)) {
    if (typeof json[0] === 'string' && json[0].trim()) return json[0];
    if (Array.isArray(json[0]) && typeof json[0][0] === 'string' && json[0][0].trim()) {
      return json.map((row: any) => (Array.isArray(row) && typeof row[0] === 'string' ? row[0] : '')).join('');
    }
  }
  return null;
}

async function browserViaGtx(text: string, targetLang: SupportedTranslationLang, sl: string): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
  const json = await fetchJsonCors(url);
  if (Array.isArray(json?.[0])) {
    const joined = json[0].map((seg: any) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : '')).join('');
    if (joined.trim()) return joined;
  }
  return null;
}

async function browserViaMyMemory(
  text: string,
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<string | null> {
  if (!text.trim() || sourceHint === targetLang) return null;
  const parts = splitChunks(text, 420);
  const translated: string[] = [];
  for (const part of parts) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(part)}&langpair=${sourceHint}|${targetLang}&de=shopnexamarketplace@gmail.com`;
    const json = await fetchJsonCors(url);
    const out = json?.responseData?.translatedText;
    if (
      typeof out !== 'string' ||
      !out.trim() ||
      /QUERY LENGTH LIMIT|MYMEMORY WARNING|INVALID LANGUAGE PAIR/i.test(out)
    ) {
      return null;
    }
    translated.push(out);
  }
  return translated.join('\n');
}

async function translateBrowserChunk(
  text: string,
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<{ text: string; ok: boolean }> {
  const clean = text.trim();
  if (!clean || (targetLang !== 'es' && isAlreadyInTargetScript(clean, targetLang))) {
    return { text, ok: true };
  }
  const detected = detectSourceHint(clean, sourceHint);
  const sl = detected !== targetLang ? detected : 'auto';
  const { masked, restore } = protectBrand(text);

  const attempts = [
    () => browserViaClients5(masked, targetLang, sl),
    () => browserViaGtx(masked, targetLang, sl),
    () => browserViaMyMemory(masked, targetLang, detected),
  ];

  for (const run of attempts) {
    const rawOut = await run();
    if (rawOut && rawOut.trim()) {
      const restored = restore(rawOut);
      if (isValidOutput(restored, targetLang, text)) {
        return { text: restored, ok: true };
      }
    }
  }
  return { text, ok: false };
}

async function translateBrowserText(
  text: string,
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<{ text: string; ok: boolean }> {
  const raw = String(text || '');
  if (!raw.trim()) return { text: raw, ok: true };
  if (targetLang !== 'es' && isAlreadyInTargetScript(raw, targetLang)) {
    return { text: raw, ok: true };
  }
  const chunks = splitChunks(raw, 1100);
  const out: string[] = [];
  let ok = true;
  for (const chunk of chunks) {
    const res = await translateBrowserChunk(chunk, targetLang, sourceHint);
    if (!res.ok) ok = false;
    out.push(res.text);
  }
  return { text: out.join('\n'), ok };
}

async function translateBrowserBatch(
  items: string[],
  targetLang: SupportedTranslationLang,
  sourceHint: 'bn' | 'ar' | 'en'
): Promise<{ values: string[]; ok: boolean }> {
  const out = [...items];
  const pending: number[] = [];
  for (let i = 0; i < items.length; i++) {
    const val = (items[i] || '').trim();
    if (!val) continue;
    if (targetLang !== 'es' && isAlreadyInTargetScript(val, targetLang)) continue;
    pending.push(i);
  }
  if (pending.length === 0) return { values: out, ok: true };

  let allOk = true;
  let group: number[] = [];
  let groupLen = 0;

  const flush = async (idxs: number[]) => {
    if (idxs.length === 0) return;
    if (idxs.length === 1) {
      const res = await translateBrowserText(items[idxs[0]], targetLang, sourceHint);
      out[idxs[0]] = res.text;
      if (!res.ok) allOk = false;
      return;
    }
    const packed = idxs.map((idx, pos) => `[#${pos}] ${items[idx].replace(/\r?\n+/g, ' ')}`).join('\n');
    const res = await translateBrowserChunk(packed, targetLang, sourceHint);
    if (res.ok) {
      const map = new Map<number, string>();
      const norm = (s: string) =>
        s
          .replace(/[\u09E6-\u09EF]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
          .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
      for (const line of res.text.split(/\r?\n/)) {
        const m = line.match(/^[\[\(【]?\s*#?\s*([0-9\u09E6-\u09EF\u0660-\u0669]+)\s*[\]\)】:.]\s*(.*)$/);
        if (m) map.set(Number(norm(m[1])), m[2].trim());
      }
      if (map.size === idxs.length) {
        for (let pos = 0; pos < idxs.length; pos++) {
          const v = map.get(pos);
          if (v) out[idxs[pos]] = v;
        }
        return;
      }
    }
    for (const idx of idxs) {
      const single = await translateBrowserText(items[idx], targetLang, sourceHint);
      out[idx] = single.text;
      if (!single.ok) allOk = false;
    }
  };

  for (const idx of pending) {
    const est = items[idx].length + 10;
    if (group.length > 0 && groupLen + est > 1050) {
      await flush(group);
      group = [];
      groupLen = 0;
    }
    group.push(idx);
    groupLen += est;
  }
  await flush(group);
  return { values: out, ok: allOk };
}

export async function translateProductInBrowser(
  product: Product,
  targetLang: SupportedTranslationLang
): Promise<ProductBnTranslation | null> {
  const flightKey = `${product.id}:${targetLang}:${product.updated_at || ''}`;
  const existing = inFlightBrowserTranslations.get(flightKey);
  if (existing) return existing;

  const task = (async (): Promise<ProductBnTranslation | null> => {
    try {
      const sample = `${product.name || ''} ${product.short_description || ''}`.trim();
      const sourceHint = detectSourceHint(sample, 'en');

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
      const colors = (product.colors || []).map((c) => c.name || '');
      const vars = (product.variations || []).map((v) => v.variant_name || v.model_name || '');
      const specEntries = Object.entries(product.specs || {});
      const specKeys = specEntries.map(([k]) => k);
      const specVals = specEntries.map(([, v]) => String(v));

      const combined = [...shortFields, ...highlights, ...colors, ...vars, ...specKeys, ...specVals];
      const batchRes = await translateBrowserBatch(combined, targetLang, sourceHint);

      let offset = 0;
      const take = (len: number) => {
        const slice = batchRes.values.slice(offset, offset + len);
        offset += len;
        return slice;
      };
      const shortVals = take(shortFields.length);
      const highlightVals = take(highlights.length);
      const colorVals = take(colors.length);
      const varVals = take(vars.length);
      const specKeyVals = take(specKeys.length);
      const specValVals = take(specVals.length);

      const shortDescRes = await translateBrowserText(product.short_description || '', targetLang, sourceHint);
      const fullDescRes = await translateBrowserText(product.full_description || '', targetLang, sourceHint);

      const specs: Record<string, string> = {};
      for (let i = 0; i < specEntries.length; i++) {
        const k = (specKeyVals[i] || specEntries[i][0]).trim();
        const v = (specValVals[i] || String(specEntries[i][1])).trim();
        specs[k] = v;
      }

      const translatedName = shortVals[0]?.trim() || product.name;
      const changedAnything =
        translatedName !== (product.name || '').trim() ||
        shortDescRes.text.trim() !== (product.short_description || '').trim() ||
        fullDescRes.text.trim() !== (product.full_description || '').trim() ||
        isAlreadyInTargetScript(translatedName, targetLang);

      if (!changedAnything && !batchRes.ok) {
        return null;
      }

      const result: ProductBnTranslation = {
        name: translatedName,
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
        color_names: colorVals.map((n, idx) => n.trim() || colors[idx] || ''),
        variation_names: varVals.map((n, idx) => n.trim() || vars[idx] || ''),
        specs,
        source_hash: batchRes.ok && shortDescRes.ok && fullDescRes.ok ? `browser_${Date.now()}` : 'retry_pending',
        updated_at: new Date().toISOString(),
      };

      saveClientTranslationCache(product.id, targetLang, product.updated_at || '', result);
      return result;
    } catch {
      return null;
    } finally {
      inFlightBrowserTranslations.delete(flightKey);
    }
  })();

  inFlightBrowserTranslations.set(flightKey, task);
  return task;
}

export function loadClientTranslationCache(
  productId: number,
  lang: SupportedTranslationLang,
  updatedAt: string
): ProductBnTranslation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CLIENT_TR_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, { updatedAt: string; tr: ProductBnTranslation }>;
    const entry = map?.[`${productId}:${lang}`];
    if (!entry || entry.updatedAt !== updatedAt || !entry.tr) return null;
    return entry.tr;
  } catch {
    return null;
  }
}

export function saveClientTranslationCache(
  productId: number,
  lang: SupportedTranslationLang,
  updatedAt: string,
  tr: ProductBnTranslation
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(CLIENT_TR_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, { updatedAt: string; tr: ProductBnTranslation }>) : {};
    map[`${productId}:${lang}`] = { updatedAt, tr };
    const keys = Object.keys(map);
    if (keys.length > 80) {
      for (const oldKey of keys.slice(0, keys.length - 80)) {
        delete map[oldKey];
      }
    }
    window.localStorage.setItem(CLIENT_TR_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export async function saveClientTranslationToServer(
  productId: number,
  lang: SupportedTranslationLang,
  translation: ProductBnTranslation,
  adminToken: string | null
): Promise<ProductBnTranslation | null> {
  if (!adminToken) return null;
  try {
    const res = await fetch(`/api/admin/products/${productId}/client-translation`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ lang, translation }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.ok && data.translation) {
      return data.translation as ProductBnTranslation;
    }
    return null;
  } catch {
    return null;
  }
}
