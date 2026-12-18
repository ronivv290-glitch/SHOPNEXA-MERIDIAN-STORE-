import React, { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  Lock,
  Eye,
  EyeOff,
  Package,
  Link2,
  Clock,
  CheckCircle2,
  XCircle,
  LogOut,
  RefreshCw,
  Edit3,
  ShieldCheck,
  ArrowLeft,
  Plus,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateCategory } from '../i18n.ts';
import type { Category, Product } from '../types.ts';
import { AdminProductEditor } from './AdminProductEditor.tsx';
import { SmartImage } from './SmartImage.tsx';

export interface ProductUploadSubmission {
  id: number;
  submitted_by: string;
  submission_source: string;
  target_product_id: number | null;
  submission_status: 'pending' | 'processing' | 'accepted' | 'rejected';
  product_name: string;
  category_id: number;
  category_name: string;
  selling_price: number;
  currency: string;
  total_stock: number;
  thumbnail_url: string;
  payload: Record<string, any>;
  admin_note: string;
  published_product_id: number | null;
  created_at: string;
  reviewed_at: string | null;
}

function buildEditableProductFromSubmission(sub: ProductUploadSubmission): Product {
  const p = sub.payload || {};
  return {
    id: sub.id,
    product_code: String(p.product_code || ''),
    sku: String(p.sku || ''),
    name: String(p.name || sub.product_name || ''),
    brand: String(p.brand || ''),
    manufacturer: String(p.manufacturer || ''),
    product_type: p.product_type === 'affiliate' ? 'affiliate' : 'own',
    category_id: Number(p.category_id || sub.category_id || 1),
    category_name: sub.category_name || '',
    subcategory: String(p.subcategory || ''),
    short_description: String(p.short_description || ''),
    full_description: String(p.full_description || ''),
    highlights: Array.isArray(p.highlights) ? p.highlights : [],
    country_of_origin: String(p.country_of_origin || ''),
    images: Array.isArray(p.images) ? p.images : sub.thumbnail_url ? [sub.thumbnail_url] : [],
    video_url: String(p.video_url || ''),
    status: p.status === 'draft' || p.status === 'out_of_stock' ? p.status : 'active',
    is_featured: Boolean(p.is_featured ?? true),
    is_new_arrival: Boolean(p.is_new_arrival ?? true),
    is_trending: Boolean(p.is_trending ?? false),
    is_best_seller: Boolean(p.is_best_seller ?? false),
    is_special_offer: Boolean(p.is_special_offer ?? false),
    is_recommended: Boolean(p.is_recommended ?? true),
    collection_tag: String(p.collection_tag || ''),
    original_price: Number(p.original_price || 0),
    selling_price: Number(p.selling_price || sub.selling_price || 0),
    discount_amount: Number(p.discount_amount || 0),
    discount_percentage: Number(p.discount_percentage || 0),
    sale_price: Number(p.sale_price || 0),
    currency: String(p.currency || sub.currency || 'BDT'),
    wholesale_price: Number(p.wholesale_price || 0),
    shipping_cost: Number(p.shipping_cost || 0),
    tax_rate: Number(p.tax_rate || 0),
    tax_info: String(p.tax_info || ''),
    package_contents: String(p.package_contents || ''),
    number_of_pieces: Number(p.number_of_pieces || 0),
    package_quantity: Number(p.package_quantity || 0),
    package_length: String(p.package_length || ''),
    package_width: String(p.package_width || ''),
    package_height: String(p.package_height || ''),
    package_weight: String(p.package_weight || ''),
    shipping_weight: String(p.shipping_weight || ''),
    included_accessories: String(p.included_accessories || ''),
    specs: p.specs && typeof p.specs === 'object' ? p.specs : {},
    size_chart: Array.isArray(p.size_chart) ? p.size_chart : [],
    total_stock: Number(p.total_stock ?? sub.total_stock ?? 0),
    low_stock_threshold: Number(p.low_stock_threshold || 0),
    affiliate_url: String(p.affiliate_url || ''),
    estimated_delivery: String(p.estimated_delivery || ''),
    shipping_info: String(p.shipping_info || ''),
    return_policy: String(p.return_policy || ''),
    validity_value: Number(p.validity_value || 0),
    validity_unit: p.validity_unit === 'months' || p.validity_unit === 'years' ? p.validity_unit : 'none',
    expires_at: typeof p.expires_at === 'string' ? p.expires_at : null,
    colors: Array.isArray(p.colors) ? p.colors : [],
    sizes: Array.isArray(p.sizes) ? p.sizes : [],
    variations: Array.isArray(p.variations) ? p.variations : [],
    bn_translation: p.bn_translation || undefined,
    created_at: sub.created_at,
    updated_at: sub.created_at,
  } as Product;
}

export function ProductUploadView() {
  const { language, navigate, showToast, adminToken, formatPrice, categories: storeCategories } = useStore();

  // Upload session token kept strictly in JS memory
  const [pmToken, setPmToken] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [pmCategories, setPmCategories] = useState<Category[]>(storeCategories);
  const [submissions, setSubmissions] = useState<ProductUploadSubmission[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'accepted' | 'rejected'>('all');

  const [editorState, setEditorState] = useState<{
    open: boolean;
    defaultType: 'own' | 'affiliate';
    submission: ProductUploadSubmission | null;
  }>({ open: false, defaultType: 'own', submission: null });

  const checkStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/pm/auth/status', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      setSetupRequired(Boolean(data?.setupRequired));
    } catch {
      setSetupRequired(false);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const loadPortalData = useCallback(
    async (token: string) => {
      setLoadingList(true);
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [catRes, subRes] = await Promise.all([
          fetch('/api/pm/categories', { headers, cache: 'no-store' }),
          fetch('/api/pm/submissions', { headers, cache: 'no-store' }),
        ]);
        if (catRes.status === 401 || catRes.status === 403 || subRes.status === 401 || subRes.status === 403) {
          setPmToken(null);
          showToast(
            tr(language, 'Session expired. Please enter the password again.', 'সেশন শেষ হয়েছে। আবার পাসওয়ার্ড দিয়ে লগইন করুন।'),
            'info'
          );
          return;
        }
        if (catRes.ok) {
          const cats = await catRes.json();
          if (Array.isArray(cats) && cats.length > 0) setPmCategories(cats);
        }
        if (subRes.ok) {
          const subs = await subRes.json();
          if (Array.isArray(subs)) setSubmissions(subs);
        }
      } catch {
        showToast(tr(language, 'Could not load submitted products.', 'জমা দেওয়া পণ্যগুলো লোড করা যায়নি।'), 'error');
      } finally {
        setLoadingList(false);
      }
    },
    [language, showToast]
  );

  useEffect(() => {
    if (pmToken) {
      void loadPortalData(pmToken);
    }
  }, [pmToken, loadPortalData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const trimmed = password.trim();
    if (!trimmed) {
      setAuthError(tr(language, 'Please enter the password.', 'দয়া করে পাসওয়ার্ড লিখুন।'));
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/pm/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ password: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) {
        setAuthError(
          data?.error === 'Incorrect password.'
            ? tr(language, 'Incorrect password. Please try again.', 'পাসওয়ার্ড ভুল হয়েছে। আবার চেষ্টা করুন।')
            : data?.error || tr(language, 'Could not unlock portal.', 'লগইন করা যায়নি।')
        );
        return;
      }
      setPassword('');
      setPmToken(data.token);
      showToast(tr(language, 'Product Upload portal unlocked!', 'প্রোডাক্ট আপলোড পোর্টাল আনলক হয়েছে!'), 'success');
    } catch {
      setAuthError(tr(language, 'Network error. Please try again.', 'নেটওয়ার্ক সমস্যা হয়েছে। আবার চেষ্টা করুন।'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminQuickSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const trimmed = password.trim();
    if (trimmed.length < 6) {
      setAuthError(tr(language, 'Password must be at least 6 characters.', 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }
    if (!adminToken) return;
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/pm-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ password: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setAuthError(data?.error || tr(language, 'Failed to save password.', 'পাসওয়ার্ড সেভ করা যায়নি।'));
        return;
      }
      setSetupRequired(false);
      showToast(
        tr(language, 'Upload password saved! Signing in...', 'আপলোড পাসওয়ার্ড সেভ হয়েছে! লগইন হচ্ছে...'),
        'success'
      );
      const loginRes = await fetch('/api/pm/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ password: trimmed }),
      });
      const loginData = await loginRes.json().catch(() => ({}));
      setPassword('');
      if (loginRes.ok && loginData?.token) {
        setPmToken(loginData.token);
      }
    } catch {
      setAuthError(tr(language, 'Network error. Please try again.', 'নেটওয়ার্ক সমস্যা হয়েছে। আবার চেষ্টা করুন।'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    const token = pmToken;
    setPmToken(null);
    setSubmissions([]);
    setEditorState({ open: false, defaultType: 'own', submission: null });
    if (token) {
      await fetch('/api/pm/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
      }).catch(() => null);
    }
    showToast(tr(language, 'Signed out of Product Upload.', 'প্রোডাক্ট আপলোড থেকে সাইন আউট হয়েছে।'), 'info');
  };

  if (statusLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-zinc-600">
        {tr(language, 'Loading Product Upload...', 'প্রোডাক্ট আপলোড লোড হচ্ছে...')}
      </div>
    );
  }

  if (!pmToken) {
    return (
      <div className="min-h-[70vh] bg-[#F5F7FA] py-12 px-4 flex items-center justify-center">
        <div className="w-full max-w-md bg-white rounded-2xl border border-zinc-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#11245C]/10 text-[#11245C] flex items-center justify-center">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-zinc-900">
                {tr(language, 'Product Upload', 'প্রোডাক্ট আপলোড')}
              </h1>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                {setupRequired
                  ? tr(
                      language,
                      'Set an upload password first so your team can submit own & partner products for your approval.',
                      'টিম মেম্বার বা আপলোডারকে নিজস্ব ও পার্টনার পণ্য জমা দেওয়ার সুযোগ দিতে আগে একটি পাসওয়ার্ড সেট করুন।'
                    )
                  : tr(
                      language,
                      'Enter the password provided by the store admin to upload Own or Partner products.',
                      'নিজস্ব বা পার্টনার পণ্য আপলোড করতে অ্যাডমিনের দেওয়া পাসওয়ার্ড লিখুন।'
                    )}
              </p>
            </div>
          </div>

          {setupRequired && !adminToken ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 leading-relaxed flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  {tr(
                    language,
                    'The upload password has not been set yet. Sign in to the Admin Dashboard → Pending Approvals to set it.',
                    'এখনো আপলোড পাসওয়ার্ড সেট করা হয়নি। পাসওয়ার্ড সেট করতে অ্যাডমিন ড্যাশবোর্ডে লগইন করে "অপেক্ষমাণ পণ্য" ট্যাবে যান।'
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate({ page: 'admin' })}
                className="w-full py-2.5 px-4 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{tr(language, 'Go to Admin Dashboard', 'অ্যাডমিন ড্যাশবোর্ডে যান')}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={setupRequired ? handleAdminQuickSetup : handleLogin} className="space-y-4">
              {setupRequired && adminToken && (
                <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-[#11245C]">
                  {tr(
                    language,
                    'You are signed in as Admin. Choose the password you will share with product uploaders (min 6 characters).',
                    'আপনি অ্যাডমিন হিসেবে লগইন আছেন। আপনি যাদের প্রোডাক্ট আপলোড করতে দেবেন তাদের জন্য একটি পাসওয়ার্ড সেট করুন (কমপক্ষে ৬ অক্ষর)।'
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="pm-upload-password" className="block text-xs font-semibold text-zinc-700">
                  {setupRequired
                    ? tr(language, 'New Upload Password', 'নতুন আপলোড পাসওয়ার্ড')
                    : tr(language, 'Upload Password', 'আপলোড পাসওয়ার্ড')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="pm-upload-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={setupRequired ? 'new-password' : 'current-password'}
                    placeholder={tr(language, 'Enter password...', 'পাসওয়ার্ড লিখুন...')}
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-zinc-300 bg-white text-sm text-zinc-900 focus:border-[#11245C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? tr(language, 'Hide password', 'পাসওয়ার্ড লুকান') : tr(language, 'Show password', 'পাসওয়ার্ড দেখুন')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 px-4 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {authBusy
                  ? tr(language, 'Please wait...', 'অপেক্ষা করুন...')
                  : setupRequired
                  ? tr(language, 'Save Password & Open Portal', 'পাসওয়ার্ড সেভ করে ঢুকুন')
                  : tr(language, 'Unlock Product Upload', 'প্রোডাক্ট আপলোড খুলুন')}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-zinc-100 flex items-center justify-center">
            <button
              type="button"
              onClick={() => navigate({ page: 'home' })}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-[#11245C] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{tr(language, 'Back to Store', 'স্টোরে ফিরে যান')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pendingCount = submissions.filter((s) => s.submission_status === 'pending' || s.submission_status === 'processing').length;
  const acceptedCount = submissions.filter((s) => s.submission_status === 'accepted').length;
  const rejectedCount = submissions.filter((s) => s.submission_status === 'rejected').length;

  const filteredSubmissions = submissions.filter((s) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending') return s.submission_status === 'pending' || s.submission_status === 'processing';
    return s.submission_status === statusFilter;
  });

  return (
    <div className="min-h-[75vh] bg-[#F5F7FA] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Bar */}
        <div className="bg-white rounded-2xl border border-zinc-200 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#11245C] text-white flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-zinc-900">
                {tr(language, 'Product Upload Portal', 'প্রোডাক্ট আপলোড পোর্টাল')}
              </h1>
              <p className="text-xs text-zinc-500 mt-0.5">
                {tr(
                  language,
                  'Uploaded products wait in the Admin Dashboard until accepted and published.',
                  'এখানে আপলোড করা পণ্যগুলো অ্যাডমিন ড্যাশবোর্ডে ঝুলে থাকবে — অ্যাডমিন একসেপ্ট করলেই পাবলিশ হবে।'
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadPortalData(pmToken)}
              disabled={loadingList}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:border-[#11245C] text-xs font-semibold text-zinc-700 hover:text-[#11245C] transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              <span>{tr(language, 'Refresh', 'রিফ্রেশ')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:border-red-300 text-xs font-semibold text-zinc-700 hover:text-red-600 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{tr(language, 'Sign Out', 'সাইন আউট')}</span>
            </button>
          </div>
        </div>

        {/* Own & Partner Upload Action Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setEditorState({ open: true, defaultType: 'own', submission: null })}
            className="text-left bg-white hover:border-[#11245C] rounded-2xl border border-zinc-200 p-5 flex items-start gap-4 shadow-sm transition-all group"
          >
            <div className="w-11 h-11 rounded-xl bg-[#11245C] text-white flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-bold text-zinc-900 group-hover:text-[#11245C]">
                  {tr(language, 'Upload Own Product', 'নিজস্ব পণ্য আপলোড করুন')}
                </h2>
                <Plus className="w-4 h-4 text-[#11245C] shrink-0" />
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                {tr(
                  language,
                  'Same full upload form with photos, colors, sizes, variations, price & stock.',
                  'অ্যাডমিনের মতোই পূর্ণাঙ্গ ফর্ম — ছবি, রঙ, সাইজ, ভ্যারিয়েশন, দাম ও স্টকসহ।'
                )}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setEditorState({ open: true, defaultType: 'affiliate', submission: null })}
            className="text-left bg-white hover:border-[#E11D48] rounded-2xl border border-zinc-200 p-5 flex items-start gap-4 shadow-sm transition-all group"
          >
            <div className="w-11 h-11 rounded-xl bg-[#E11D48] text-white flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-bold text-zinc-900 group-hover:text-[#E11D48]">
                  {tr(language, 'Upload Partner Product', 'পার্টনার পণ্য আপলোড করুন')}
                </h2>
                <Plus className="w-4 h-4 text-[#E11D48] shrink-0" />
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                {tr(
                  language,
                  'Add a trusted partner / affiliate product link with full details & photos.',
                  'বিশ্বস্ত পার্টনার পণ্যের লিংক, ছবি ও সম্পূর্ণ বিবরণসহ জমা দিন।'
                )}
              </p>
            </div>
          </button>
        </div>

        {/* Summary + Submissions List */}
        <div className="bg-white rounded-2xl border border-zinc-200 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-zinc-900">
              {tr(language, 'Submitted Products', 'জমা দেওয়া পণ্যসমূহ')} ({submissions.length})
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: tr(language, `All (${submissions.length})`, `সব (${submissions.length})`) },
                  { id: 'pending', label: tr(language, `Pending (${pendingCount})`, `অপেক্ষমাণ (${pendingCount})`) },
                  { id: 'accepted', label: tr(language, `Accepted (${acceptedCount})`, `পাবলিশ হয়েছে (${acceptedCount})`) },
                  { id: 'rejected', label: tr(language, `Rejected (${rejectedCount})`, `বাতিল (${rejectedCount})`) },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors ${
                    statusFilter === f.id
                      ? 'bg-[#11245C] text-white border-[#11245C]'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-[#11245C]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredSubmissions.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500 border border-dashed border-zinc-200 rounded-xl">
              {tr(
                language,
                'No products in this list yet. Use the Own or Partner button above to upload one.',
                'এই তালিকায় এখনো কোনো পণ্য নেই। ওপরের নিজস্ব বা পার্টনার বাটন থেকে পণ্য আপলোড করুন।'
              )}
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {filteredSubmissions.map((sub) => {
                const isPartner = sub.payload?.product_type === 'affiliate';
                const isPending = sub.submission_status === 'pending' || sub.submission_status === 'processing';
                const isAccepted = sub.submission_status === 'accepted';
                return (
                  <div key={sub.id} className="py-4 flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-16 h-16 rounded-xl bg-[#F5F7FA] border border-zinc-200 overflow-hidden shrink-0">
                      <SmartImage
                        src={sub.thumbnail_url || sub.payload?.images?.[0] || ''}
                        alt={sub.product_name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            isPartner
                              ? 'bg-[#E11D48]/10 text-[#E11D48]'
                              : 'bg-[#11245C]/10 text-[#11245C]'
                          }`}
                        >
                          {isPartner ? tr(language, 'PARTNER', 'পার্টনার') : tr(language, 'OWN', 'নিজস্ব')}
                        </span>
                        {isPending && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                            <Clock className="w-3 h-3" />
                            {tr(language, 'Waiting for Admin', 'অ্যাডমিনের অনুমোদনের অপেক্ষায়')}
                          </span>
                        )}
                        {isAccepted && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" />
                            {tr(language, 'Published', 'পাবলিশ হয়েছে')}
                          </span>
                        )}
                        {sub.submission_status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-red-100 text-red-700">
                            <XCircle className="w-3 h-3" />
                            {tr(language, 'Rejected', 'বাতিল হয়েছে')}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-zinc-900 truncate">{sub.product_name}</h3>
                      <p className="text-xs text-zinc-500">
                        {sub.category_name ? translateCategory(sub.category_name, language) : ''} ·{' '}
                        <span className="font-mono font-semibold text-zinc-800">
                          {formatPrice(sub.selling_price, sub.currency || 'BDT')}
                        </span>
                        {!isPartner && (
                          <>
                            {' · '}
                            {tr(language, 'Stock:', 'স্টক:')} {sub.total_stock}
                          </>
                        )}
                      </p>
                      {sub.admin_note && (
                        <p className="text-xs text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 mt-1">
                          <span className="font-semibold">{tr(language, 'Admin note:', 'অ্যাডমিনের নোট:')}</span> {sub.admin_note}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {sub.submission_status === 'pending' && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditorState({
                              open: true,
                              defaultType: isPartner ? 'affiliate' : 'own',
                              submission: sub,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 hover:border-[#11245C] text-xs font-semibold text-zinc-700 hover:text-[#11245C] transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{tr(language, 'Edit', 'সম্পাদনা')}</span>
                        </button>
                      )}
                      {isAccepted && sub.published_product_id && (
                        <button
                          type="button"
                          onClick={() => navigate({ page: 'product', productId: sub.published_product_id! })}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{tr(language, 'View Live', 'লাইভ দেখুন')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {editorState.open && (
        <AdminProductEditor
          key={editorState.submission ? `pm-edit-${editorState.submission.id}` : `pm-new-${editorState.defaultType}`}
          mode="submission"
          submissionId={editorState.submission?.id ?? null}
          authTokenOverride={pmToken}
          initialProduct={editorState.submission ? buildEditableProductFromSubmission(editorState.submission) : null}
          defaultType={editorState.defaultType}
          categories={pmCategories.length > 0 ? pmCategories : storeCategories}
          onClose={() => setEditorState({ open: false, defaultType: 'own', submission: null })}
          onSaved={async () => {
            await loadPortalData(pmToken);
          }}
        />
      )}
    </div>
  );
}
