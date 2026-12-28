import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { extractJsonObject, generateWithFreeBackupProviders, getFreeAiProviderStatus } from './freeAiFallback.ts';

export const MAX_AI_PHOTOS = 10;
const MAX_TOTAL_IMAGE_BASE64_BYTES = 24 * 1024 * 1024;

export interface ProductAiDraftInput {
  prompt: string;
  productType: 'own' | 'affiliate';
  language: 'en' | 'bn' | 'ar' | 'es';
  categories: Array<{ id: number; name: string }>;
  imageDataUrl?: string;
  imageDataUrls?: string[];
  existingImagePath?: string;
  uploadsDir: string;
  legacyUploadsDir: string;
}

export interface ProductAiDraftResult {
  name: string;
  brand: string;
  category_id: number;
  subcategory: string;
  country_of_origin: string;
  collection_tag: string;
  original_price?: number;
  selling_price?: number;
  currency?: string;
  total_stock?: number;
  package_weight?: string;
  estimated_delivery?: string;
  short_description: string;
  full_description: string;
  highlights: string[];
  specs: Array<{ key: string; value: string }>;
}

export class ProductAiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function getGeminiApiKey(): string {
  const raw = (process.env.GEMINI_API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') return '';
  return raw;
}

function parseDataUrlImage(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.trim().match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) return null;
  const cleanBase64 = match[2].replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length > 10 * 1024 * 1024) return null;
  return { mimeType, data: cleanBase64 };
}

function loadLocalUploadImage(
  imagePath: string,
  uploadsDir: string,
  legacyUploadsDir: string
): { mimeType: string; data: string } | null {
  if (!imagePath.startsWith('/uploads/')) return null;
  const safeName = path.basename(imagePath);
  if (!safeName || safeName === '.' || safeName === '..') return null;
  const ext = path.extname(safeName).toLowerCase();
  const mimeType = EXT_TO_MIME[ext];
  if (!mimeType) return null;

  for (const dir of [uploadsDir, legacyUploadsDir]) {
    if (!dir) continue;
    const full = path.join(dir, safeName);
    try {
      if (fs.existsSync(full)) {
        const stat = fs.statSync(full);
        if (stat.size > 0 && stat.size <= 8 * 1024 * 1024) {
          return { mimeType, data: fs.readFileSync(full).toString('base64') };
        }
      }
    } catch {
      // try next candidate directory
    }
  }
  return null;
}

function extractGeminiError(err: unknown): ProductAiError {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const statusMatch = rawMsg.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 502;

  if (/API_KEY_INVALID|API key not valid/i.test(rawMsg) || status === 400 || status === 403) {
    return new ProductAiError(
      status === 403 ? 403 : 400,
      'API_KEY_INVALID',
      'GEMINI_API_KEY is invalid or does not have permission. Please check the key in your Render Environment Variables or Settings > Secrets.'
    );
  }
  if (/RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMsg) || status === 429) {
    return new ProductAiError(
      429,
      'RESOURCE_EXHAUSTED',
      'Gemini API quota limit reached. Please wait a moment and try again or upgrade your API billing tier.'
    );
  }
  return new ProductAiError(502, 'GEMINI_REQUEST_FAILED', 'Could not generate product details right now. Please try again.');
}

function collectImagePayloads(input: {
  imageDataUrl?: string;
  imageDataUrls?: string[];
  existingImagePath?: string;
  uploadsDir: string;
  legacyUploadsDir: string;
}): Array<{ mimeType: string; data: string }> {
  const candidates: string[] = [];
  if (Array.isArray(input.imageDataUrls) && input.imageDataUrls.length > 0) {
    for (const raw of input.imageDataUrls) {
      if (typeof raw === 'string' && raw.trim()) {
        candidates.push(raw);
      }
      if (candidates.length >= MAX_AI_PHOTOS) break;
    }
  } else if (typeof input.imageDataUrl === 'string' && input.imageDataUrl.trim()) {
    candidates.push(input.imageDataUrl);
  }

  const payloads: Array<{ mimeType: string; data: string }> = [];
  let totalBytes = 0;
  for (const dataUrl of candidates) {
    const parsed = parseDataUrlImage(dataUrl);
    if (!parsed) continue;
    if (totalBytes + parsed.data.length > MAX_TOTAL_IMAGE_BASE64_BYTES) {
      throw new ProductAiError(
        413,
        'IMAGES_TOO_LARGE',
        'Total image size is too large for AI analysis. Please select smaller photos or fewer than 10 images.'
      );
    }
    payloads.push(parsed);
    totalBytes += parsed.data.length;
  }

  if (payloads.length === 0 && input.existingImagePath) {
    const existing = loadLocalUploadImage(input.existingImagePath, input.uploadsDir, input.legacyUploadsDir);
    if (existing) payloads.push(existing);
  }

  return payloads;
}

export async function generateProductDraftWithGemini(input: ProductAiDraftInput): Promise<ProductAiDraftResult> {
  const apiKey = getGeminiApiKey();
  const backupStatus = getFreeAiProviderStatus();
  if (!apiKey && !backupStatus.groqConfigured && !backupStatus.openRouterConfigured) {
    throw new ProductAiError(
      503,
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY (or free backup GROQ_API_KEY / OPENROUTER_API_KEY) is not configured on the server yet.'
    );
  }

  const trimmedPrompt = input.prompt.trim().slice(0, 2000);
  const imagePayloads = collectImagePayloads(input);

  if (!trimmedPrompt && imagePayloads.length === 0) {
    throw new ProductAiError(
      400,
      'INPUT_REQUIRED',
      'Please enter a short product description/name or attach at least one product photo.'
    );
  }

  const ai = apiKey
    ? new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

  const validCategoryIds = new Set(input.categories.map((c) => c.id));
  const fallbackCategoryId = input.categories[0]?.id || 1;
  const categoriesList = input.categories.map((c) => `- id: ${c.id}, name: ${c.name}`).join('\n');
  const langLabel =
    input.language === 'bn'
      ? 'Bengali (বাংলা)'
      : input.language === 'ar'
      ? 'Arabic'
      : input.language === 'es'
      ? 'Spanish'
      : 'English';

  const contentBlocks: Array<
    { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }
  > = [];

  for (const img of imagePayloads) {
    contentBlocks.push({
      type: 'image',
      mime_type: img.mimeType,
      data: img.data,
    });
  }

  const multiPhotoHint =
    imagePayloads.length > 1
      ? `Carefully analyze ALL ${imagePayloads.length} attached product photos together (angles, packaging, labels, tags, colors, accessories, and close-up details) to produce one accurate, unified product listing.`
      : 'Infer the product details accurately from the attached photo.';

  contentBlocks.push({
    type: 'text',
    text: [
      `Generate complete e-commerce listing copy for this ${input.productType === 'affiliate' ? 'trusted partner' : 'direct-selling'} product on SHOPNEXA MERIDIAN STORE.`,
      trimmedPrompt ? `Seller note:\n${trimmedPrompt}${imagePayloads.length > 1 ? `\n\n${multiPhotoHint}` : ''}` : multiPhotoHint,
      `Write all text fields naturally in ${langLabel}. Keep brand names and technical specs accurate.`,
      `Pick the single best matching category_id from this list:\n${categoriesList}`,
      'Automatically fill EVERY field including pricing: if the seller mentions prices use them verbatim; if not, realistically estimate market compare/original_price (আনুমানিক/বাজার মূল্য) and competitive selling_price (মূল বিক্রয় মূল্য) in BDT (or the requested currency). Ensure original_price >= selling_price > 0. Infer total_stock (default 20 if unspecified), package_weight, and estimated_delivery (e.g. "2-4 business days").',
    ].join('\n\n'),
  });

  let rawJsonText = '';
  let lastErr: unknown = null;
  if (ai) {
    for (const model of ['gemini-3.5-flash-lite', 'gemini-helium'] as const) {
      try {
        const interaction = await ai.interactions.create({
          model,
          system_instruction:
            'You are an expert e-commerce catalog editor for SHOPNEXA MERIDIAN STORE. Output clean, conversion-ready product copy with accurate or realistically estimated pricing matching the exact JSON schema.',
          input: contentBlocks,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                name: { type: 'string', description: 'Concise, searchable product title.' },
                brand: { type: 'string', description: 'Brand name if visible/known, otherwise empty string.' },
                category_id: { type: 'integer', description: 'Matching numeric ID from the provided category list.' },
                subcategory: { type: 'string', description: 'Specific subcategory label.' },
                country_of_origin: { type: 'string', description: 'Country if stated or typical origin.' },
                collection_tag: { type: 'string', description: 'Short 1-3 word merchandising tag.' },
                original_price: { type: 'number', description: 'Estimated regular/market compare-at price (always >= selling_price).' },
                selling_price: { type: 'number', description: 'Main/selling price extracted from prompt or realistically estimated.' },
                currency: { type: 'string', description: '3-letter currency code, default BDT.' },
                total_stock: { type: 'integer', description: 'Stock count from prompt, or default 20.' },
                package_weight: { type: 'string', description: 'Estimated package weight like "0.5 kg".' },
                estimated_delivery: { type: 'string', description: 'Estimated delivery window like "2-4 days".' },
                short_description: { type: 'string', description: '1-2 sentence summary for product cards.' },
                full_description: { type: 'string', description: 'Structured, clear product description.' },
                highlights: {
                  type: 'array',
                  items: { type: 'string' },
                  description: '4 to 6 concise key bullet points.',
                },
                specs: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      key: { type: 'string' },
                      value: { type: 'string' },
                    },
                    required: ['key', 'value'],
                  },
                  description: 'Up to 6 factual specification key/value pairs.',
                },
              },
              required: [
                'name',
                'brand',
                'category_id',
                'subcategory',
                'country_of_origin',
                'collection_tag',
                'original_price',
                'selling_price',
                'currency',
                'total_stock',
                'short_description',
                'full_description',
                'highlights',
                'specs',
              ],
            },
          },
        });
        rawJsonText = interaction.output_text?.trim() || '';
        if (rawJsonText) break;
      } catch (err) {
        lastErr = err;
      }
    }
  }

  if (!rawJsonText && (backupStatus.groqConfigured || backupStatus.openRouterConfigured)) {
    const textPrompt = [
      `Generate complete e-commerce listing JSON for this ${input.productType === 'affiliate' ? 'trusted partner' : 'direct-selling'} product on SHOPNEXA MERIDIAN STORE.`,
      trimmedPrompt ? `Seller note:\n${trimmedPrompt}` : 'Create a clean starter draft matching the category list.',
      `Write all text fields naturally in ${langLabel}.`,
      `Pick the single best matching category_id from:\n${categoriesList}`,
      'Return ONLY a valid JSON object with keys: name, brand, category_id (integer), subcategory, country_of_origin, collection_tag, original_price (number >= selling_price), selling_price (number > 0), currency ("BDT"), total_stock (integer), package_weight, estimated_delivery, short_description, full_description, highlights (array of strings), specs (array of {key, value}).',
    ].join('\n\n');
    const backup = await generateWithFreeBackupProviders({
      systemInstruction:
        'You are an expert e-commerce catalog editor for SHOPNEXA MERIDIAN STORE. Return strictly valid JSON only.',
      userPrompt: textPrompt,
      jsonMode: true,
      maxTokens: 2048,
    });
    if (backup?.text) {
      rawJsonText = backup.text;
    }
  }

  if (!rawJsonText && lastErr) {
    throw extractGeminiError(lastErr);
  }

  if (!rawJsonText) {
    throw new ProductAiError(502, 'GEMINI_EMPTY_RESPONSE', 'AI returned an empty response. Please try again.');
  }

  const parsed = extractJsonObject<Record<string, unknown>>(rawJsonText);
  if (!parsed) {
    throw new ProductAiError(502, 'GEMINI_INVALID_JSON', 'Could not parse AI response. Please try again.');
  }

  const candidateCatId = Number(parsed.category_id);
  const categoryId = Number.isInteger(candidateCatId) && validCategoryIds.has(candidateCatId)
    ? candidateCatId
    : fallbackCategoryId;

  const highlights = Array.isArray(parsed.highlights)
    ? parsed.highlights.map((h) => String(h ?? '').trim()).filter(Boolean).slice(0, 8)
    : [];

  const specs = Array.isArray(parsed.specs)
    ? parsed.specs
        .map((item) => {
          const obj = item as { key?: unknown; value?: unknown };
          return {
            key: String(obj?.key ?? '').trim().slice(0, 80),
            value: String(obj?.value ?? '').trim().slice(0, 160),
          };
        })
        .filter((s) => s.key && s.value)
        .slice(0, 8)
    : [];

  const rawSelling = Number(parsed.selling_price);
  const rawOriginal = Number(parsed.original_price);
  const sellingPrice = Number.isFinite(rawSelling) && rawSelling > 0 ? Math.round(rawSelling) : 0;
  const originalPrice =
    Number.isFinite(rawOriginal) && rawOriginal > 0
      ? Math.max(Math.round(rawOriginal), sellingPrice)
      : sellingPrice > 0
      ? Math.round(sellingPrice * 1.15)
      : 0;
  const rawStock = Number(parsed.total_stock);
  const totalStock = Number.isFinite(rawStock) && rawStock >= 0 ? Math.round(rawStock) : 20;
  const currency = String(parsed.currency ?? 'BDT').trim().toUpperCase().slice(0, 6) || 'BDT';

  return {
    name: String(parsed.name ?? '').trim().slice(0, 180),
    brand: String(parsed.brand ?? '').trim().slice(0, 80),
    category_id: categoryId,
    subcategory: String(parsed.subcategory ?? '').trim().slice(0, 80),
    country_of_origin: String(parsed.country_of_origin ?? '').trim().slice(0, 80),
    collection_tag: String(parsed.collection_tag ?? '').trim().slice(0, 60),
    original_price: originalPrice,
    selling_price: sellingPrice,
    currency,
    total_stock: totalStock,
    package_weight: String(parsed.package_weight ?? '').trim().slice(0, 60),
    estimated_delivery: String(parsed.estimated_delivery ?? '2-4 days').trim().slice(0, 80),
    short_description: String(parsed.short_description ?? '').trim().slice(0, 500),
    full_description: String(parsed.full_description ?? '').trim().slice(0, 5000),
    highlights,
    specs,
  };
}

export interface ProductAiChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface ProductAiChatInput {
  message: string;
  history: ProductAiChatMessage[];
  currentForm?: Record<string, unknown>;
  productType: 'own' | 'affiliate';
  language: 'en' | 'bn' | 'ar' | 'es';
  categories: Array<{ id: number; name: string }>;
  imageDataUrl?: string;
  imageDataUrls?: string[];
  existingImagePath?: string;
  uploadsDir: string;
  legacyUploadsDir: string;
}

export interface ProductAiChatResult {
  reply: string;
  has_draft_update: boolean;
  draft: Partial<ProductAiDraftResult> | null;
}

export async function chatWithProductAiAssistant(input: ProductAiChatInput): Promise<ProductAiChatResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new ProductAiError(
      503,
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the server yet. Add it in Render Environment Variables or Settings > Secrets.'
    );
  }

  const trimmedMsg = input.message.trim().slice(0, 2000);
  const imagePayloads = collectImagePayloads(input);

  if (!trimmedMsg && imagePayloads.length === 0) {
    throw new ProductAiError(400, 'INPUT_REQUIRED', 'Please write a message or attach at least one product photo.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const validCategoryIds = new Set(input.categories.map((c) => c.id));
  const categoriesList = input.categories.map((c) => `- id: ${c.id}, name: ${c.name}`).join('\n');
  const langLabel =
    input.language === 'bn'
      ? 'Bengali (বাংলা)'
      : input.language === 'ar'
      ? 'Arabic'
      : input.language === 'es'
      ? 'Spanish'
      : 'English';

  const recentHistory = Array.isArray(input.history)
    ? input.history
        .slice(-10)
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
        .map((m) => `${m.role === 'user' ? 'Seller' : 'Assistant'}: ${m.text.trim().slice(0, 800)}`)
        .join('\n')
    : '';

  const formSummary = input.currentForm
    ? JSON.stringify({
        name: String(input.currentForm.name || '').slice(0, 180),
        brand: String(input.currentForm.brand || '').slice(0, 80),
        category_id: Number(input.currentForm.category_id) || undefined,
        subcategory: String(input.currentForm.subcategory || '').slice(0, 80),
        country_of_origin: String(input.currentForm.country_of_origin || '').slice(0, 80),
        collection_tag: String(input.currentForm.collection_tag || '').slice(0, 60),
        short_description: String(input.currentForm.short_description || '').slice(0, 400),
        full_description: String(input.currentForm.full_description || '').slice(0, 1200),
      })
    : '{}';

  const contentBlocks: Array<
    { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }
  > = [];

  for (const img of imagePayloads) {
    contentBlocks.push({
      type: 'image',
      mime_type: img.mimeType,
      data: img.data,
    });
  }

  const photoContextText =
    imagePayloads.length > 1
      ? `The seller attached ${imagePayloads.length} product photos. Analyze ALL ${imagePayloads.length} photos together (different angles, labels, packaging, colors, variants, accessories, and close-up details) to create one unified, accurate product draft.`
      : imagePayloads.length === 1
      ? 'The seller attached a product photo. Analyze it, explain what you see, and prepare a complete product draft.'
      : '';

  contentBlocks.push({
    type: 'text',
    text: [
      `You are the private product upload assistant for the owner/manager of SHOPNEXA MERIDIAN STORE (${input.productType === 'affiliate' ? 'trusted partner product' : 'direct-selling own product'}).`,
      `Reply naturally and helpfully in ${langLabel} (or match the language of the seller's latest message).`,
      `Available categories:\n${categoriesList}`,
      `Current product form values:\n${formSummary}`,
      recentHistory ? `Recent conversation:\n${recentHistory}` : '',
      photoContextText,
      trimmedMsg
        ? `Seller's latest message:\n${trimmedMsg}`
        : imagePayloads.length > 1
        ? `Analyze all ${imagePayloads.length} attached photos, explain what you see across them, and prepare a complete product draft.`
        : 'The seller attached a product photo. Analyze it, explain what you see, and prepare a complete product draft.',
      'Rules:\n- In "reply", give a friendly, practical response (answer questions, explain changes, suggest tips like better photos/pricing/keywords).\n- If the seller wants to create, fill, rewrite, or adjust any product form fields (or attached one or more product photos), set "has_draft_update" to true and include the complete updated draft fields in "draft" (keep fields the seller did not ask to change consistent with the current form, and use empty strings/arrays only if unknown).\n- If the seller is just asking a general question/chatting without requesting form changes, set "has_draft_update" to false and omit changes.\n- Never invent fake warranties, fake certifications, or fake prices.',
    ]
      .filter(Boolean)
      .join('\n\n'),
  });

  let rawJsonText = '';
  let lastErr: unknown = null;
  for (const model of ['gemini-3.5-flash-lite', 'gemini-helium'] as const) {
    try {
      const interaction = await ai.interactions.create({
        model,
        system_instruction:
          'You are a friendly, expert private e-commerce product assistant for SHOPNEXA MERIDIAN STORE. You chat directly with the store owner to prepare, refine, and optimize product listings. Always respond with valid JSON matching the schema.',
        input: contentBlocks,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Conversational reply to the seller in their language.',
              },
              has_draft_update: {
                type: 'boolean',
                description: 'True when draft fields should be applied to the product form.',
              },
              draft: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  brand: { type: 'string' },
                  category_id: { type: 'integer' },
                  subcategory: { type: 'string' },
                  country_of_origin: { type: 'string' },
                  collection_tag: { type: 'string' },
                  short_description: { type: 'string' },
                  full_description: { type: 'string' },
                  highlights: { type: 'array', items: { type: 'string' } },
                  specs: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        key: { type: 'string' },
                        value: { type: 'string' },
                      },
                      required: ['key', 'value'],
                    },
                  },
                },
              },
            },
            required: ['reply', 'has_draft_update'],
          },
        },
      });
      rawJsonText = interaction.output_text?.trim() || '';
      if (rawJsonText) break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!rawJsonText && lastErr) {
    throw extractGeminiError(lastErr);
  }

  if (!rawJsonText) {
    throw new ProductAiError(502, 'GEMINI_EMPTY_RESPONSE', 'Gemini returned an empty response. Please try again.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJsonText) as Record<string, unknown>;
  } catch {
    throw new ProductAiError(502, 'GEMINI_INVALID_JSON', 'Could not parse AI response. Please try again.');
  }

  const reply = String(parsed.reply ?? '').trim().slice(0, 3000) || 'Done.';
  const hasDraft = Boolean(parsed.has_draft_update && parsed.draft && typeof parsed.draft === 'object');
  if (!hasDraft) {
    return { reply, has_draft_update: false, draft: null };
  }

  const d = parsed.draft as Record<string, unknown>;
  const cleanDraft: Partial<ProductAiDraftResult> = {};
  if (typeof d.name === 'string' && d.name.trim()) cleanDraft.name = d.name.trim().slice(0, 180);
  if (typeof d.brand === 'string' && d.brand.trim()) cleanDraft.brand = d.brand.trim().slice(0, 80);
  const catId = Number(d.category_id);
  if (Number.isInteger(catId) && validCategoryIds.has(catId)) cleanDraft.category_id = catId;
  if (typeof d.subcategory === 'string' && d.subcategory.trim()) cleanDraft.subcategory = d.subcategory.trim().slice(0, 80);
  if (typeof d.country_of_origin === 'string' && d.country_of_origin.trim()) {
    cleanDraft.country_of_origin = d.country_of_origin.trim().slice(0, 80);
  }
  if (typeof d.collection_tag === 'string' && d.collection_tag.trim()) {
    cleanDraft.collection_tag = d.collection_tag.trim().slice(0, 60);
  }
  if (typeof d.short_description === 'string' && d.short_description.trim()) {
    cleanDraft.short_description = d.short_description.trim().slice(0, 500);
  }
  if (typeof d.full_description === 'string' && d.full_description.trim()) {
    cleanDraft.full_description = d.full_description.trim().slice(0, 5000);
  }
  if (Array.isArray(d.highlights)) {
    const hs = d.highlights.map((h) => String(h ?? '').trim()).filter(Boolean).slice(0, 8);
    if (hs.length > 0) cleanDraft.highlights = hs;
  }
  if (Array.isArray(d.specs)) {
    const ss = d.specs
      .map((item) => {
        const obj = item as { key?: unknown; value?: unknown };
        return {
          key: String(obj?.key ?? '').trim().slice(0, 80),
          value: String(obj?.value ?? '').trim().slice(0, 160),
        };
      })
      .filter((s) => s.key && s.value)
      .slice(0, 8);
    if (ss.length > 0) cleanDraft.specs = ss;
  }

  const actuallyHasFields = Object.keys(cleanDraft).length > 0;
  return {
    reply,
    has_draft_update: actuallyHasFields,
    draft: actuallyHasFields ? cleanDraft : null,
  };
}
