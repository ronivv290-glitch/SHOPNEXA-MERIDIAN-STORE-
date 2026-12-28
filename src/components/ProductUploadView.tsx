import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateCategory } from '../i18n.ts';
import { optimizeProductImage } from '../utils/imageOptimizer.ts';
import { formatElapsedSec, useElapsedTimer } from '../hooks/useElapsedTimer.ts';

export interface ProductUploadSubmission {
  id: number;
  product_name: string;
  category_name?: string;
  selling_price: number;
  currency: string;
  total_stock: number;
  thumbnail_url?: string;
  submission_status: 'pending' | 'processing' | 'accepted' | 'rejected';
  admin_note?: string;
  published_product_id?: number | null;
  created_at: string;
  payload?: any;
}

interface AutoUploadedDraft {
  name: string;
  brand: string;
  category_id: number;
  category_name?: string;
  subcategory: string;
  country_of_origin: string;
  collection_tag: string;
  original_price: number;
  selling_price: number;
  discount_amount: number;
  discount_percentage: number;
  currency: string;
  total_stock: number;
  package_weight?: string;
  estimated_delivery?: string;
  short_description: string;
  full_description: string;
  highlights: string[];
  specs: Array<{ key: string; value: string }>;
  product_type: 'own' | 'affiliate';
  images: string[];
}

export function ProductUploadView() {
  const { language, categories, showToast, navigate, refreshStore } = useStore();
  const [mode, setMode] = useState<'ai' | 'manual'>('ai');

  // AI Auto Upload state
  const [aiMessage, setAiMessage] = useState('');
  const [aiFiles, setAiFiles] = useState<Array<{ file: File; preview: string }>>([]);
  const [aiProductType, setAiProductType] = useState<'own' | 'affiliate'>('own');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPreparing, setAiPreparing] = useState(false);
  const [reviewDraft, setReviewDraft] = useState<AutoUploadedDraft | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [aiDoneDuration, setAiDoneDuration] = useState<number | null>(null);
  const aiFileInputRef = useRef<HTMLInputElement | null>(null);

  // Manual Upload state
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('10');
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ? String(categories[0].id) : '1');
  const [description, setDescription] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Live elapsed timers
  const aiUploadTimer = useElapsedTimer(aiBusy);
  const reviewSaveTimer = useElapsedTimer(reviewSaving);
  const manualSubmitTimer = useElapsedTimer(submitting);

  useEffect(() => {
    if (categories.length === 0) {
      void refreshStore(true);
      return;
    }
    const valid = categories.some((c) => String(c.id) === String(categoryId));
    if (!valid) {
      setCategoryId(String(categories[0].id));
    }
  }, [categories, categoryId, refreshStore]);

  const handleSelectAiFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (aiFileInputRef.current) aiFileInputRef.current.value = '';
    if (selected.length === 0) return;

    setAiPreparing(true);
    try {
      const imageFiles = selected.filter((raw) => raw.type.startsWith('image/'));
      const prepared = await Promise.all(
        imageFiles.map(async (raw) => {
          const optimized = await optimizeProductImage(raw, 1024, 1024, 0.78);
          return { file: optimized, preview: URL.createObjectURL(optimized) };
        })
      );
      if (prepared.length > 0) {
        setAiFiles((prev) => [...prev, ...prepared]);
      }
    } finally {
      setAiPreparing(false);
    }
  };

  const removeAiFile = (index: number) => {
    setAiFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleAiAutoUpload = async () => {
    if ((!aiMessage.trim() && aiFiles.length === 0) || aiBusy || aiPreparing) {
      showToast(
        tr(
          language,
          'Add at least one photo or a short description.',
          'কমপক্ষে একটি ছবি অথবা পণ্যের বিবরণ লিখুন।'
        ),
        'error'
      );
      return;
    }

    setAiBusy(true);
    setAiDoneDuration(null);
    setReviewConfirmed(false);
    const startedAt = Date.now();
    try {
      const formData = new FormData();
      formData.append('message', aiMessage.trim());
      formData.append('product_type', aiProductType);
      formData.append('language', language);
      for (const item of aiFiles) {
        formData.append('images', item.file);
      }

      const res = await fetch('/api/products/ai-auto-upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.draft) {
        throw new Error(data?.error || 'AI auto upload failed');
      }

      setAiDoneDuration((Date.now() - startedAt) / 1000);
      setReviewDraft(data.draft as AutoUploadedDraft);
      setAiMessage('');
      aiFiles.forEach((f) => URL.revokeObjectURL(f.preview));
      setAiFiles([]);
      void refreshStore(true);
      showToast(
        tr(
          language,
          'AI filled all fields and uploaded the product! Please review below.',
          'AI সব ঘর পূরণ করে আপলোড করেছে! নিচে চেক করে নিন।'
        ),
        'success'
      );
    } catch (err: any) {
      showToast(
        err?.message || tr(language, 'AI auto upload failed', 'AI অটো আপলোড ব্যর্থ হয়েছে'),
        'error'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveReviewedProduct = async () => {
    if (!reviewDraft) return;
    setReviewSaving(true);
    try {
      const formData = new FormData();
      formData.append('name', reviewDraft.name);
      formData.append('brand', reviewDraft.brand);
      formData.append('selling_price', String(reviewDraft.selling_price || 0));
      formData.append('original_price', String(reviewDraft.original_price || 0));
      formData.append('total_stock', String(reviewDraft.total_stock || 0));
      formData.append('category_id', String(reviewDraft.category_id || 1));
      formData.append('description', reviewDraft.full_description || reviewDraft.short_description);
      if (reviewDraft.images?.[0]) {
        formData.append('thumbnailUrl', reviewDraft.images[0]);
      }

      const res = await fetch('/api/products/upload', {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Failed to save');
      }
      setReviewConfirmed(true);
      void refreshStore(true);
      showToast(
        tr(language, 'Product verified and saved!', 'পণ্যটি যাচাই করে সংরক্ষণ করা হয়েছে!'),
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Save failed', 'error');
    } finally {
      setReviewSaving(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !price.trim()) {
      showToast(tr(language, 'Product name and price are required', 'পণ্যের নাম ও মূল্য আবশ্যক'), 'error');
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('name', name.trim());
      formData.append('brand', brand.trim());
      formData.append('selling_price', price.trim());
      formData.append('total_stock', stock.trim() || '10');
      formData.append('category_id', categoryId);
      formData.append('description', description.trim());
      if (imageFile) {
        formData.append('images', imageFile);
      }

      const res = await fetch('/api/products/upload', {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Upload failed');
      }
      setSubmitted(true);
      setName('');
      setBrand('');
      setPrice('');
      setStock('10');
      setDescription('');
      setImageFile(null);
      void refreshStore(true);
      showToast(tr(language, 'Product submitted successfully!', 'পণ্য সফলভাবে জমা হয়েছে!'), 'success');
    } catch (err: any) {
      showToast(err?.message || tr(language, 'Upload failed', 'আপলোড ব্যর্থ হয়েছে'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-5">
      <button
        type="button"
        onClick={() => navigate({ page: 'home' })}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-[#11245C]"
      >
        <ArrowLeft className="w-4 h-4" />
        {tr(language, 'Back to Store', 'স্টোরে ফিরে যান')}
      </button>

      <div className="bg-white border border-zinc-200 p-5 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#11245C] text-white flex items-center justify-center">
              {mode === 'ai' ? <Sparkles className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-xl font-bold text-zinc-900">
                {tr(language, 'AI Auto Product Upload', 'AI অটো প্রোডাক্ট আপলোড')}
              </h1>
              <p className="text-xs text-zinc-500">
                {tr(
                  language,
                  'Post photos & a short message — AI fills every field with estimated & selling prices automatically.',
                  'ছবি ও সংক্ষিপ্ত বিবরণ মেসেজে দিন — AI আনুমানিক ও মূল দামসহ সব ঘর পূরণ করে আপলোড করবে, আপনি শুধু চেক করবেন।'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('ai')}
              className={`px-3 py-1.5 rounded-md inline-flex items-center gap-1.5 ${
                mode === 'ai' ? 'bg-white text-[#11245C] shadow-sm' : 'text-zinc-600'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {tr(language, 'AI Auto', 'AI অটো')}
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`px-3 py-1.5 rounded-md inline-flex items-center gap-1.5 ${
                mode === 'manual' ? 'bg-white text-[#11245C] shadow-sm' : 'text-zinc-600'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              {tr(language, 'Manual Form', 'ম্যানুয়াল')}
            </button>
          </div>
        </div>

        {mode === 'ai' ? (
          <div className="space-y-5">
            <div className="border border-zinc-200 rounded-xl p-4 bg-zinc-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-zinc-800">
                  {tr(language, 'Product Type', 'পণ্যের ধরন')}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAiProductType('own')}
                    className={`px-3 py-1 rounded-md border font-semibold ${
                      aiProductType === 'own'
                        ? 'bg-[#11245C] text-white border-[#11245C]'
                        : 'bg-white text-zinc-700 border-zinc-300'
                    }`}
                  >
                    {tr(language, 'Own Product', 'নিজস্ব পণ্য')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiProductType('affiliate')}
                    className={`px-3 py-1 rounded-md border font-semibold ${
                      aiProductType === 'affiliate'
                        ? 'bg-[#11245C] text-white border-[#11245C]'
                        : 'bg-white text-zinc-700 border-zinc-300'
                    }`}
                  >
                    {tr(language, 'Partner / Affiliate', 'পার্টনার / অ্যাফিলিয়েট')}
                  </button>
                </div>
              </div>

              {aiFiles.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-700">
                      {tr(language, `${aiFiles.length} photo(s) attached`, `${aiFiles.length}টি ছবি যুক্ত হয়েছে`)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        aiFiles.forEach((f) => URL.revokeObjectURL(f.preview));
                        setAiFiles([]);
                      }}
                      className="text-red-600 font-semibold hover:underline"
                    >
                      {tr(language, 'Clear all', 'সব মুছুন')}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {aiFiles.map((item, idx) => (
                      <div key={`ai-file-${idx}`} className="relative w-16 h-16 shrink-0">
                        <img
                          src={item.preview}
                          alt={`Selected ${idx + 1}`}
                          className="w-16 h-16 object-cover rounded-lg border border-zinc-300"
                        />
                        <button
                          type="button"
                          onClick={() => removeAiFile(idx)}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-900 hover:bg-red-600 text-white flex items-center justify-center"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {aiPreparing && (
                <p className="text-xs text-blue-700">
                  {tr(language, 'Preparing photos...', 'ছবিগুলো প্রস্তুত হচ্ছে...')}
                </p>
              )}

              <textarea
                rows={4}
                value={aiMessage}
                onChange={(e) => setAiMessage(e.target.value)}
                placeholder={tr(
                  language,
                  'Paste product details here (name, color, price, stock, or just a quick note)... AI will auto-estimate missing fields & prices.',
                  'পণ্যের নাম, বিবরণ, স্টক বা দাম এখানে মেসেজের মতো লিখে দিন (দাম না লিখলেও AI আনুমানিক ও মূল দাম বসিয়ে সব ঘর পূরণ করবে)...'
                )}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg bg-white focus:outline-none focus:border-[#11245C] resize-y"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    ref={aiFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => void handleSelectAiFiles(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={aiPreparing || aiBusy}
                    onClick={() => aiFileInputRef.current?.click()}
                    className="px-3.5 py-2 bg-white border border-zinc-300 hover:border-[#11245C] text-zinc-800 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ImageIcon className="w-4 h-4 text-[#11245C]" />
                    {tr(language, 'Add Photos (Unlimited)', 'ছবি যোগ করুন (আনলিমিটেড)')}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={aiBusy || aiPreparing || (!aiMessage.trim() && aiFiles.length === 0)}
                  onClick={() => void handleAiAutoUpload()}
                  className="px-5 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] disabled:bg-zinc-300 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  {aiBusy ? (
                    <span className="font-mono inline-flex items-center gap-1.5">
                      {tr(language, 'AI Uploading...', 'AI আপলোড হচ্ছে...')} {aiUploadTimer.label}
                    </span>
                  ) : (
                    tr(language, 'Auto Fill & Upload with AI', 'AI দিয়ে অটো পূরণ ও আপলোড করুন')
                  )}
                </button>
              </div>
              {aiBusy && (
                <div className="flex items-center gap-2 text-xs text-[#11245C] bg-[#EEF2FF] border border-[#C7D2FE] rounded-lg px-3 py-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    {tr(
                      language,
                      'AI is reading your photos & details and uploading...',
                      'AI আপনার ছবি ও বিবরণ পড়ে সব ঘর পূরণ করছে...'
                    )}
                  </span>
                  <span className="ml-auto font-mono font-bold">{aiUploadTimer.label}</span>
                </div>
              )}
            </div>

            {reviewDraft && (
              <div className="border-2 border-emerald-300 bg-emerald-50/40 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-emerald-800 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>
                      {reviewConfirmed
                        ? tr(language, 'Checked & Saved Live!', 'চেক করে সফলভাবে সেভ করা হয়েছে!')
                        : tr(language, 'AI Auto-Filled & Uploaded — Check Details Below', 'AI সব ঘর পূরণ করে আপলোড করেছে — এখন চেক করুন')}
                    </span>
                    {aiDoneDuration !== null && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-700 bg-white border border-emerald-200 px-2 py-0.5 rounded-full">
                        <Clock className="w-3 h-3" />
                        {formatElapsedSec(aiDoneDuration)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setReviewDraft(null)}
                    className="text-xs text-zinc-600 hover:text-zinc-900 underline"
                  >
                    {tr(language, 'Upload Another', 'আরেকটি আপলোড')}
                  </button>
                </div>

                {reviewDraft.images?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {reviewDraft.images.map((url, idx) => (
                      <img
                        key={`rev-img-${idx}`}
                        src={url}
                        alt={`${reviewDraft.name} ${idx + 1}`}
                        className="w-16 h-16 object-cover rounded border border-zinc-200 bg-white"
                      />
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="block space-y-1">
                    <span className="font-semibold text-zinc-700">{tr(language, 'Product Name', 'পণ্যের নাম')}</span>
                    <input
                      type="text"
                      value={reviewDraft.name}
                      onChange={(e) => setReviewDraft({ ...reviewDraft, name: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-300 bg-white rounded"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-zinc-700">{tr(language, 'Brand', 'ব্র্যান্ড')}</span>
                    <input
                      type="text"
                      value={reviewDraft.brand}
                      onChange={(e) => setReviewDraft({ ...reviewDraft, brand: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-300 bg-white rounded"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-zinc-700">
                      {tr(language, `Estimated / Original Price (${reviewDraft.currency})`, `আনুমানিক / বাজার দাম (${reviewDraft.currency})`)}
                    </span>
                    <input
                      type="number"
                      min="0"
                      value={reviewDraft.original_price}
                      onChange={(e) =>
                        setReviewDraft({ ...reviewDraft, original_price: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3 py-2 border border-zinc-300 bg-white rounded font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-zinc-700">
                      {tr(language, `Main / Selling Price (${reviewDraft.currency})`, `মূল / বিক্রয় দাম (${reviewDraft.currency})`)}
                    </span>
                    <input
                      type="number"
                      min="0"
                      value={reviewDraft.selling_price}
                      onChange={(e) =>
                        setReviewDraft({ ...reviewDraft, selling_price: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3 py-2 border border-zinc-300 bg-white rounded font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-zinc-700">{tr(language, 'Category', 'ক্যাটাগরি')}</span>
                    <select
                      value={String(reviewDraft.category_id)}
                      onChange={(e) =>
                        setReviewDraft({ ...reviewDraft, category_id: Number(e.target.value) || (categories[0]?.id ?? 1) })
                      }
                      className="w-full px-3 py-2 border border-zinc-300 bg-white text-zinc-900 rounded focus:border-[#11245C] focus:outline-none"
                    >
                      {categories.length === 0 ? (
                        <option value={String(reviewDraft.category_id || 1)} className="bg-white text-zinc-900">
                          {tr(language, 'Loading categories...', 'ক্যাটাগরি লোড হচ্ছে...')}
                        </option>
                      ) : (
                        categories.map((c) => (
                          <option key={c.id} value={String(c.id)} className="bg-white text-zinc-900">
                            {translateCategory(c.name, language)}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-zinc-700">{tr(language, 'Stock Quantity', 'স্টক সংখ্যা')}</span>
                    <input
                      type="number"
                      min="0"
                      value={reviewDraft.total_stock}
                      onChange={(e) =>
                        setReviewDraft({ ...reviewDraft, total_stock: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3 py-2 border border-zinc-300 bg-white rounded font-mono"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-zinc-700">{tr(language, 'Short Description', 'সংক্ষিপ্ত বিবরণ')}</span>
                  <textarea
                    rows={2}
                    value={reviewDraft.short_description}
                    onChange={(e) => setReviewDraft({ ...reviewDraft, short_description: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-300 bg-white rounded"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-zinc-700">{tr(language, 'Full Description', 'সম্পূর্ণ বিবরণ')}</span>
                  <textarea
                    rows={4}
                    value={reviewDraft.full_description}
                    onChange={(e) => setReviewDraft({ ...reviewDraft, full_description: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-300 bg-white rounded"
                  />
                </label>

                {reviewDraft.highlights?.length > 0 && (
                  <div className="bg-white border border-zinc-200 rounded p-3 text-xs space-y-1">
                    <p className="font-semibold text-zinc-800">{tr(language, 'Highlights', 'মূল বৈশিষ্ট্য')}</p>
                    <ul className="list-disc list-inside text-zinc-600 space-y-0.5">
                      {reviewDraft.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {reviewDraft.specs?.length > 0 && (
                  <div className="bg-white border border-zinc-200 rounded p-3 text-xs space-y-1">
                    <p className="font-semibold text-zinc-800">{tr(language, 'Specifications', 'স্পেসিফিকেশন')}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-zinc-600">
                      {reviewDraft.specs.map((s, i) => (
                        <div key={i}>
                          <strong className="text-zinc-800">{s.key}:</strong> {s.value}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={reviewSaving}
                    onClick={() => void handleSaveReviewedProduct()}
                    className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {reviewSaving ? (
                      <span className="font-mono">
                        {tr(language, 'Saving...', 'সংরক্ষণ হচ্ছে...')} {reviewSaveTimer.label}
                      </span>
                    ) : (
                      tr(language, 'Confirm & Save Changes', 'চেক শেষ, সেভ করুন')
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleManualSubmit} className="space-y-4">
            {submitted && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{tr(language, 'Your submission has been received.', 'আপনার পণ্যটি সফলভাবে জমা হয়েছে।')}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-zinc-700">
                  {tr(language, 'Product Name *', 'পণ্যের নাম *')}
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-[#11245C]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-zinc-700">
                  {tr(language, 'Brand', 'ব্র্যান্ড')}
                </span>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-[#11245C]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-zinc-700">
                  {tr(language, 'Selling Price *', 'বিক্রয় মূল্য *')}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-[#11245C]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-zinc-700">
                  {tr(language, 'Stock Quantity', 'স্টক পরিমাণ')}
                </span>
                <input
                  type="number"
                  min="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-[#11245C]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-zinc-700">
                  {tr(language, 'Category', 'ক্যাটাগরি')}
                </span>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white text-zinc-900 focus:outline-none focus:border-[#11245C]"
                >
                  {categories.length === 0 ? (
                    <option value={categoryId || '1'} className="bg-white text-zinc-900">
                      {tr(language, 'Loading categories...', 'ক্যাটাগরি লোড হচ্ছে...')}
                    </option>
                  ) : (
                    categories.map((c) => (
                      <option key={c.id} value={String(c.id)} className="bg-white text-zinc-900">
                        {translateCategory(c.name, language)}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-zinc-700">
                {tr(language, 'Description', 'বিবরণ')}
              </span>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-[#11245C]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-zinc-700">
                {tr(language, 'Product Image', 'পণ্যের ছবি')}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-zinc-600 file:mr-3 file:py-2 file:px-3 file:border file:border-zinc-300 file:bg-zinc-50 file:text-xs file:font-semibold"
              />
            </label>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-6 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] disabled:bg-zinc-300 text-white text-xs font-semibold tracking-wide transition-colors"
              >
                {submitting ? (
                  <span className="font-mono">
                    {tr(language, 'Submitting...', 'জমা হচ্ছে...')} {manualSubmitTimer.label}
                  </span>
                ) : (
                  tr(language, 'Submit Product', 'পণ্য জমা দিন')
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}