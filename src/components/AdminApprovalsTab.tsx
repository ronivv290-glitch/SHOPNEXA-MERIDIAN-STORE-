import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Eye,
  EyeOff,
  Copy,
  Trash2,
  ExternalLink,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  KeyRound,
  ShieldAlert,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateCategory } from '../i18n.ts';
import { copyTextToClipboard } from '../utils/productUrl.ts';
import { SmartImage } from './SmartImage.tsx';
import type { ProductUploadSubmission } from './ProductUploadView.tsx';

export interface PmConfig {
  configured: boolean;
  envConfigured: boolean;
  updatedAt: string | null;
  lastLoginAt: string | null;
  pendingCount: number;
}

interface AdminApprovalsTabProps {
  adminToken: string;
  submissions: ProductUploadSubmission[];
  pmConfig: PmConfig | null;
  onRefresh: () => Promise<void>;
  onRefreshStore: () => Promise<void>;
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AdminApprovalsTab({
  adminToken,
  submissions,
  pmConfig,
  onRefresh,
  onRefreshStore,
}: AdminApprovalsTabProps) {
  const { language, showToast, formatPrice, navigate } = useStore();

  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [confirmLock, setConfirmLock] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [filter, setFilter] = useState<'pending' | 'accepted' | 'rejected' | 'all'>('pending');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const uploadUrl = typeof window !== 'undefined' ? `${window.location.origin}/?page=upload` : '/?page=upload';

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(uploadUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
      showToast(tr(language, 'Product Upload link copied!', 'প্রোডাক্ট আপলোড লিংক কপি হয়েছে!'), 'success');
    } else {
      showToast(uploadUrl, 'info');
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPassword.trim();
    if (trimmed.length < 6) {
      showToast(
        tr(language, 'Password must be at least 6 characters.', 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'),
        'error'
      );
      return;
    }
    setPwBusy(true);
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
        showToast(
          data?.error || tr(language, 'Failed to save password.', 'পাসওয়ার্ড সেভ করা যায়নি।'),
          'error'
        );
        return;
      }
      setNewPassword('');
      setConfirmLock(false);
      await onRefresh();
      showToast(
        tr(
          language,
          'Product Upload password updated! Previous sessions were signed out.',
          'প্রোডাক্ট আপলোড পাসওয়ার্ড সেভ হয়েছে! আগের সব সেশন স্বয়ংক্রিয়ভাবে সাইন আউট হয়ে গেছে।'
        ),
        'success'
      );
    } catch {
      showToast(tr(language, 'Network error while saving password.', 'পাসওয়ার্ড সেভ করতে নেটওয়ার্ক সমস্যা হয়েছে।'), 'error');
    } finally {
      setPwBusy(false);
    }
  };

  const handleLockPortal = async () => {
    setPwBusy(true);
    try {
      const res = await fetch('/api/admin/pm-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ disable: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showToast(data?.error || tr(language, 'Could not lock portal.', 'পোর্টাল বন্ধ করা যায়নি।'), 'error');
        return;
      }
      setConfirmLock(false);
      await onRefresh();
      showToast(tr(language, 'Product Upload portal locked.', 'প্রোডাক্ট আপলোড অ্যাক্সেস বন্ধ করা হয়েছে।'), 'info');
    } catch {
      showToast(tr(language, 'Network error.', 'নেটওয়ার্ক সমস্যা হয়েছে।'), 'error');
    } finally {
      setPwBusy(false);
    }
  };

  const handleAccept = async (sub: ProductUploadSubmission) => {
    setBusyId(sub.id);
    try {
      const res = await fetch(`/api/admin/pm-submissions/${sub.id}/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ admin_note: (notesById[sub.id] || '').trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showToast(
          data?.error || tr(language, 'Could not publish this product.', 'পণ্যটি পাবলিশ করা যায়নি।'),
          'error'
        );
        return;
      }
      await Promise.all([onRefresh(), onRefreshStore()]);
      showToast(
        tr(
          language,
          `"${sub.product_name}" accepted & published live!`,
          `"${sub.product_name}" একসেপ্ট হয়ে ওয়েবসাইটে পাবলিশ হয়েছে!`
        ),
        'success'
      );
    } catch {
      showToast(tr(language, 'Network error while accepting.', 'একসেপ্ট করতে নেটওয়ার্ক সমস্যা হয়েছে।'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (sub: ProductUploadSubmission) => {
    setBusyId(sub.id);
    try {
      const res = await fetch(`/api/admin/pm-submissions/${sub.id}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ admin_note: (notesById[sub.id] || '').trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showToast(data?.error || tr(language, 'Could not reject submission.', 'বাতিল করা যায়নি।'), 'error');
        return;
      }
      await onRefresh();
      showToast(tr(language, 'Submission marked as rejected.', 'পণ্যটি বাতিল (রিজেক্ট) করা হয়েছে।'), 'info');
    } catch {
      showToast(tr(language, 'Network error.', 'নেটওয়ার্ক সমস্যা হয়েছে।'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (subId: number) => {
    setBusyId(subId);
    try {
      const res = await fetch(`/api/admin/pm-submissions/${subId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showToast(data?.error || tr(language, 'Could not delete submission.', 'মুছে ফেলা যায়নি।'), 'error');
        return;
      }
      setConfirmDeleteId(null);
      await onRefresh();
      showToast(tr(language, 'Submission removed.', 'তালিকা থেকে মুছে ফেলা হয়েছে।'), 'success');
    } catch {
      showToast(tr(language, 'Network error.', 'নেটওয়ার্ক সমস্যা হয়েছে।'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = submissions.filter(
    (s) => s.submission_status === 'pending' || s.submission_status === 'processing'
  ).length;
  const acceptedCount = submissions.filter((s) => s.submission_status === 'accepted').length;
  const rejectedCount = submissions.filter((s) => s.submission_status === 'rejected').length;

  const filtered = submissions.filter((s) => {
    if (filter === 'all') return true;
    if (filter === 'pending') return s.submission_status === 'pending' || s.submission_status === 'processing';
    return s.submission_status === filter;
  });

  const formatDate = (raw: string | null) => {
    if (!raw) return '—';
    const d = new Date(raw.includes('T') ? raw : `${raw}Z`);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleString(language === 'bn' ? 'bn-BD' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-zinc-900">
            {tr(language, 'Pending Product Approvals', 'অপেক্ষমাণ পণ্য অনুমোদন')}
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            {tr(
              language,
              'Manage the Product Upload password and accept or reject submitted products before they go live.',
              'প্রোডাক্ট আপলোডের পাসওয়ার্ড সেট করুন এবং জমা দেওয়া পণ্যগুলো দেখে একসেপ্ট বা বাতিল করুন।'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-1.5 px-3 py-2 border border-zinc-300 bg-white hover:border-[#11245C] text-xs font-semibold text-zinc-700 hover:text-[#11245C] transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{tr(language, 'Refresh', 'রিফ্রেশ')}</span>
        </button>
      </div>

      {/* Password & Portal Share Card */}
      <div className="bg-white border border-zinc-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 bg-[#11245C]/10 text-[#11245C] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-zinc-900">
                  {tr(language, 'Product Upload Portal Password', 'প্রোডাক্ট আপলোড পাসওয়ার্ড')}
                </h3>
                {pmConfig?.envConfigured ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 bg-blue-100 text-[#11245C]">
                    {tr(language, 'Server Environment', 'সার্ভার এনভায়রনমেন্ট')}
                  </span>
                ) : pmConfig?.configured ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800">
                    {tr(language, 'Active', 'চালু আছে')}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-800">
                    {tr(language, 'Not Set Yet', 'সেট করা হয়নি')}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                {tr(
                  language,
                  'Share the link and this password only with trusted uploaders. Their uploads never publish until you click Accept.',
                  'শুধুমাত্র বিশ্বস্ত আপলোডারদের এই লিংক ও পাসওয়ার্ড দিন। আপনি একসেপ্ট না করা পর্যন্ত কোনো পণ্য পাবলিশ হবে না।'
                )}
              </p>
              {(pmConfig?.updatedAt || pmConfig?.lastLoginAt) && (
                <p className="text-[11px] text-zinc-400 mt-1">
                  {pmConfig?.updatedAt && (
                    <>
                      {tr(language, 'Updated:', 'আপডেট:')} {formatDate(pmConfig.updatedAt)}
                    </>
                  )}
                  {pmConfig?.updatedAt && pmConfig?.lastLoginAt && ' · '}
                  {pmConfig?.lastLoginAt && (
                    <>
                      {tr(language, 'Last uploader login:', 'সর্বশেষ লগইন:')} {formatDate(pmConfig.lastLoginAt)}
                    </>
                  )}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#11245C]/40 bg-white hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs font-semibold transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>
              {copiedLink
                ? tr(language, 'Link Copied!', 'লিংক কপি হয়েছে!')
                : tr(language, 'Copy Upload Page Link', 'আপলোড পেজ লিংক কপি')}
            </span>
          </button>
        </div>

        {pmConfig?.envConfigured ? (
          <div className="bg-blue-50 border border-blue-200 p-3 text-xs text-[#11245C] flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {tr(
                language,
                'The upload password is currently set in your hosting environment variables. Update it there to change or remove it.',
                'বর্তমানে আপলোড পাসওয়ার্ডটি আপনার হোস্টিং (Render) এনভায়রনমেন্ট ভ্যারিয়েবল থেকে সেট করা আছে। বদলাতে চাইলে সেখান থেকেই পরিবর্তন করুন।'
              )}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSavePassword} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder={
                  pmConfig?.configured
                    ? tr(language, 'Enter new password (min 6 chars)...', 'নতুন পাসওয়ার্ড লিখুন (কমপক্ষে ৬ অক্ষর)...')
                    : tr(language, 'Set upload password (min 6 chars)...', 'আপলোড পাসওয়ার্ড সেট করুন (কমপক্ষে ৬ অক্ষর)...')
                }
                className="w-full pl-9 pr-10 py-2 border border-zinc-300 bg-white text-xs text-zinc-900 focus:border-[#11245C] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? tr(language, 'Hide', 'লুকান') : tr(language, 'Show', 'দেখুন')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={pwBusy}
              className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              {pwBusy
                ? tr(language, 'Saving...', 'সেভ হচ্ছে...')
                : pmConfig?.configured
                ? tr(language, 'Change Password', 'পাসওয়ার্ড বদলান')
                : tr(language, 'Set Password', 'পাসওয়ার্ড সেট করুন')}
            </button>
            {pmConfig?.configured &&
              (confirmLock ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pwBusy}
                    onClick={() => void handleLockPortal()}
                    className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                  >
                    {tr(language, 'Confirm Lock', 'নিশ্চিত বন্ধ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmLock(false)}
                    className="px-2.5 py-2 border border-zinc-300 text-xs text-zinc-600 hover:text-zinc-900"
                  >
                    {tr(language, 'Cancel', 'বাতিল')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmLock(true)}
                  className="px-3 py-2 border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors"
                >
                  {tr(language, 'Lock Access', 'অ্যাক্সেস বন্ধ করুন')}
                </button>
              ))}
          </form>
        )}
      </div>

      {/* Submissions Queue */}
      <div className="bg-white border border-zinc-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'pending', label: tr(language, `Pending (${pendingCount})`, `অপেক্ষমাণ (${pendingCount})`) },
                { id: 'accepted', label: tr(language, `Accepted (${acceptedCount})`, `একসেপ্ট হয়েছে (${acceptedCount})`) },
                { id: 'rejected', label: tr(language, `Rejected (${rejectedCount})`, `বাতিল (${rejectedCount})`) },
                { id: 'all', label: tr(language, `All (${submissions.length})`, `সব (${submissions.length})`) },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 font-semibold border transition-colors ${
                  filter === f.id
                    ? 'bg-[#11245C] text-white border-[#11245C]'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:border-[#11245C]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-500 border border-dashed border-zinc-200">
            {filter === 'pending'
              ? tr(language, 'No pending products waiting for approval right now.', 'এই মুহূর্তে কোনো অপেক্ষমাণ পণ্য নেই।')
              : tr(language, 'No submissions in this filter.', 'এই তালিকায় কোনো পণ্য নেই।')}
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((sub) => {
              const p = sub.payload || {};
              const isPartner = p.product_type === 'affiliate';
              const isPending = sub.submission_status === 'pending' || sub.submission_status === 'processing';
              const isAccepted = sub.submission_status === 'accepted';
              const isExpanded = expandedId === sub.id;
              const isBusy = busyId === sub.id;
              const images: string[] = Array.isArray(p.images) ? p.images : sub.thumbnail_url ? [sub.thumbnail_url] : [];
              const colorsCount = Array.isArray(p.colors) ? p.colors.length : 0;
              const sizesCount = Array.isArray(p.sizes) ? p.sizes.length : 0;
              const varsCount = Array.isArray(p.variations) ? p.variations.length : 0;

              return (
                <div key={sub.id} className="border border-zinc-200 bg-[#F5F7FA]/50 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="w-20 h-20 bg-white border border-zinc-200 overflow-hidden shrink-0">
                      <SmartImage
                        src={sub.thumbnail_url || images[0] || ''}
                        alt={sub.product_name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 ${
                            isPartner ? 'bg-[#E11D48]/10 text-[#E11D48]' : 'bg-[#11245C]/10 text-[#11245C]'
                          }`}
                        >
                          {isPartner ? tr(language, 'PARTNER', 'পার্টনার') : tr(language, 'OWN', 'নিজস্ব')}
                        </span>
                        {isPending && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-800">
                            <Clock className="w-3 h-3" />
                            {tr(language, 'Pending', 'অপেক্ষমাণ')}
                          </span>
                        )}
                        {isAccepted && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" />
                            {tr(language, 'Accepted & Live', 'একসেপ্ট ও লাইভ')}
                          </span>
                        )}
                        {sub.submission_status === 'rejected' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 bg-red-100 text-red-700">
                            <XCircle className="w-3 h-3" />
                            {tr(language, 'Rejected', 'বাতিল')}
                          </span>
                        )}
                        <span className="text-[11px] text-zinc-400">
                          #{sub.id} · {formatDate(sub.created_at)}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-zinc-900 break-words">{sub.product_name}</h4>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-600">
                        <span>{sub.category_name ? translateCategory(sub.category_name, language) : ''}</span>
                        <span className="font-mono font-bold text-zinc-900">
                          {formatPrice(sub.selling_price, sub.currency || 'BDT')}
                        </span>
                        {!isPartner && (
                          <span>
                            {tr(language, 'Stock:', 'স্টক:')} <strong className="text-zinc-900">{sub.total_stock}</strong>
                          </span>
                        )}
                        <span>
                          {images.length} {tr(language, 'photos', 'টি ছবি')}
                        </span>
                        {(colorsCount > 0 || sizesCount > 0 || varsCount > 0) && (
                          <span>
                            {tr(language, 'Colors:', 'রঙ:')} {colorsCount} · {tr(language, 'Sizes:', 'সাইজ:')} {sizesCount} ·{' '}
                            {tr(language, 'Variants:', 'ভ্যারিয়েন্ট:')} {varsCount}
                          </span>
                        )}
                      </div>

                      {isPartner && isSafeHttpUrl(p.affiliate_url) && (
                        <a
                          href={p.affiliate_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#11245C] hover:underline break-all"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-md">{p.affiliate_url}</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Expandable Details */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : sub.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#11245C] hover:underline"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>
                        {isExpanded
                          ? tr(language, 'Hide Details', 'বিস্তারিত লুকান')
                          : tr(language, 'Inspect Full Details', 'পূর্ণ বিবরণ দেখুন')}
                      </span>
                    </button>
                    {isExpanded && (
                      <div className="mt-2 bg-white border border-zinc-200 p-3 space-y-2.5 text-xs text-zinc-700">
                        {p.brand && (
                          <p>
                            <strong className="text-zinc-900">{tr(language, 'Brand:', 'ব্র্যান্ড:')}</strong> {String(p.brand)}
                          </p>
                        )}
                        {p.short_description && (
                          <p>
                            <strong className="text-zinc-900">{tr(language, 'Short Description:', 'সংক্ষিপ্ত বিবরণ:')}</strong>{' '}
                            {String(p.short_description)}
                          </p>
                        )}
                        {p.full_description && (
                          <p className="whitespace-pre-line">
                            <strong className="text-zinc-900">{tr(language, 'Description:', 'বিস্তারিত বিবরণ:')}</strong>{' '}
                            {String(p.full_description).slice(0, 800)}
                          </p>
                        )}
                        {images.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {images.slice(0, 8).map((imgUrl, idx) => (
                              <div key={`${sub.id}-img-${idx}`} className="w-14 h-14 border border-zinc-200 overflow-hidden bg-[#F5F7FA]">
                                <SmartImage src={imgUrl} alt={`${sub.product_name} ${idx + 1}`} className="w-full h-full object-cover" />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Action Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200">
                    {!isAccepted && (
                      <input
                        type="text"
                        value={notesById[sub.id] ?? sub.admin_note ?? ''}
                        onChange={(e) => setNotesById((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                        placeholder={tr(language, 'Optional note for uploader...', 'আপলোডারের জন্য নোট (ঐচ্ছিক)...')}
                        className="flex-1 min-w-[180px] px-3 py-2 border border-zinc-300 bg-white text-xs text-zinc-900 focus:border-[#11245C] focus:outline-none"
                      />
                    )}
                    {isAccepted && sub.admin_note && (
                      <span className="text-xs text-zinc-500 flex-1">
                        {tr(language, 'Note:', 'নোট:')} {sub.admin_note}
                      </span>
                    )}

                    {(isPending || sub.submission_status === 'rejected') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAccept(sub)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isBusy
                            ? tr(language, 'Publishing...', 'পাবলিশ হচ্ছে...')
                            : tr(language, 'Accept & Publish', 'একসেপ্ট ও পাবলিশ করুন')}
                        </span>
                      </button>
                    )}

                    {isPending && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReject(sub)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-red-300 bg-white hover:bg-red-50 disabled:opacity-60 text-red-700 text-xs font-semibold transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{tr(language, 'Reject', 'বাতিল')}</span>
                      </button>
                    )}

                    {isAccepted && sub.published_product_id && (
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'product', productId: sub.published_product_id! })}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#11245C] text-[#11245C] hover:bg-[#11245C]/5 text-xs font-semibold transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{tr(language, 'View Live', 'লাইভ দেখুন')}</span>
                      </button>
                    )}

                    {confirmDeleteId === sub.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(sub.id)}
                          className="px-3 py-2 bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                        >
                          {tr(language, 'Confirm', 'নিশ্চিত')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-2 border border-zinc-300 text-xs text-zinc-600"
                        >
                          {tr(language, 'Cancel', 'না')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(sub.id)}
                        aria-label={tr(language, 'Delete', 'মুছে ফেলুন')}
                        title={tr(language, 'Delete', 'মুছে ফেলুন')}
                        className="p-2 border border-zinc-200 bg-white hover:border-red-300 text-zinc-500 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
  );
}
