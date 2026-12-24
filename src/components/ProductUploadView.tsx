import React, { useState } from 'react';
import { Upload, CheckCircle2, ArrowLeft } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr } from '../i18n.ts';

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

export function ProductUploadView() {
  const { language, categories, showToast, navigate } = useStore();
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('10');
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ? String(categories[0].id) : '1');
  const [description, setDescription] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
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
      showToast(tr(language, 'Product submitted successfully!', 'পণ্য সফলভাবে জমা হয়েছে!'), 'success');
    } catch (err: any) {
      showToast(err?.message || tr(language, 'Upload failed', 'আপলোড ব্যর্থ হয়েছে'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <button
        type="button"
        onClick={() => navigate({ page: 'home' })}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-[#11245C] mb-5"
      >
        <ArrowLeft className="w-4 h-4" />
        {tr(language, 'Back to Store', 'স্টোরে ফিরে যান')}
      </button>

      <div className="bg-white border border-zinc-200 p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-[#11245C] text-white flex items-center justify-center">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-zinc-900">
              {tr(language, 'Product Upload Portal', 'প্রোডাক্ট আপলোড পোর্টাল')}
            </h1>
            <p className="text-xs text-zinc-500">
              {tr(language, 'Submit product details for admin review and publishing.', 'অ্যাডমিন অনুমোদন ও পাবলিশের জন্য পণ্যের তথ্য জমা দিন।')}
            </p>
          </div>
        </div>

        {submitted && (
          <div className="mb-5 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{tr(language, 'Your submission has been received.', 'আপনার পণ্যটি সফলভাবে জমা হয়েছে।')}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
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
                className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-[#11245C]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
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
              {submitting
                ? tr(language, 'Submitting...', 'জমা হচ্ছে...')
                : tr(language, 'Submit Product', 'পণ্য জমা দিন')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}