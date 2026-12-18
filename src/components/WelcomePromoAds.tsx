import React, { useState } from 'react';
import { CheckCircle2, Send, X } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateApiMessage } from '../i18n.ts';

type PromoStep = '1' | '2' | 'done';

const PROMO_AD_STEP_KEY = 'shopnexa_welcome_promo_ad_step_v1';
const FALLBACK_CONTACT_EMAIL = 'shopnexamarketplace@gmail.com';
const SAFE_EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function readInitialStep(): PromoStep {
  if (typeof window === 'undefined') return '1';
  try {
    const saved = window.sessionStorage.getItem(PROMO_AD_STEP_KEY);
    if (saved === '2' || saved === 'done') return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return '1';
}

export function WelcomePromoAds() {
  const { route, settings, language, authToken, user, navigate, showToast, setPendingAfterAuthRoute } = useStore();
  const [step, setStep] = useState<PromoStep>(readInitialStep);
  const [reqEmail, setReqEmail] = useState('');
  const [reqDetails, setReqDetails] = useState('');
  const [sending, setSending] = useState(false);

  const updateStep = (next: PromoStep) => {
    setStep(next);
    try {
      window.sessionStorage.setItem(PROMO_AD_STEP_KEY, next);
    } catch {
      // Ignore storage access restrictions
    }
  };

  if (route.page === 'admin' || route.page === 'upload' || step === 'done') {
    return null;
  }

  const rawContact = (settings?.contact_email || '').trim();
  const storeContactEmail =
    rawContact && rawContact !== 'support@shopnexa.global' && SAFE_EMAIL_RE.test(rawContact)
      ? rawContact
      : FALLBACK_CONTACT_EMAIL;

  const isSignedInCustomer = Boolean(authToken && user);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = reqEmail.trim();
    const cleanDetails = reqDetails.trim();
    if (!cleanEmail || !cleanDetails || sending) return;

    setSending(true);
    try {
      const res = await fetch('/api/collection-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          request_details: cleanDetails,
          language,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setReqEmail('');
        setReqDetails('');
        updateStep('done');
        showToast(
          tr(
            language,
            'Request sent! Your requested new collection will be updated within 12 hours.',
            'ধন্যবাদ! আপনার অনুরোধ পাঠানো হয়েছে—১২ ঘণ্টার মধ্যে নতুন কালেকশন আপডেট দেওয়া হবে।'
          ),
          'success'
        );
      } else {
        showToast(
          translateApiMessage(data.error, language) ||
            tr(language, 'Could not send request. Please try again.', 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।'),
          'error'
        );
      }
    } catch {
      showToast(
        tr(language, 'Network error. Please try again.', 'নেটওয়ার্ক সমস্যা হয়েছে। আবার চেষ্টা করুন।'),
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <aside
      aria-label={tr(language, 'Store announcements', 'স্টোর বিজ্ঞপ্তি')}
      className="fixed bottom-[136px] sm:bottom-20 lg:bottom-5 left-3 right-3 sm:left-5 sm:right-auto sm:w-[360px] z-40"
    >
      {step === '1' ? (
        <div className="relative bg-white text-zinc-900 border-2 border-[#11245C]/25 rounded-xl shadow-2xl p-4 space-y-3">
          <button
            type="button"
            onClick={() => updateStep('2')}
            aria-label={tr(language, 'Close', 'বন্ধ করুন')}
            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 flex items-center justify-center text-zinc-600 hover:text-zinc-950 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="pr-8 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#11245C]">
              {tr(language, 'AD 1/2 • SHOP WITHOUT LIMITS', 'অ্যাড ১/২ • সবার জন্য কেনাকাটা')}
            </p>
            <h3 className="text-sm font-bold text-zinc-950 leading-snug">
              {tr(
                language,
                'Shop Without Registering — Or Save Account for Life',
                'রেজিস্টার ছাড়াই কিনুন — চাইলে আজীবনের জন্য সেভ রাখুন'
              )}
            </h3>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {tr(
                language,
                'You can buy any product without registering. Or register & save once to buy effortlessly for life!',
                'রেজিস্ট্রেশন ছাড়াই যেকোনো প্রোডাক্ট কিনতে পারবেন! আর চাইলে একবার রেজিস্টার করে সেভ করে রাখলে আপনি আজীবন সহজেই প্রোডাক্ট কিনতে পারবেন।'
              )}
            </p>
          </div>

          {isSignedInCustomer && (
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{tr(language, 'Account Saved ✓', 'আপনার অ্যাকাউন্ট সেভ করা আছে ✓')}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                updateStep('2');
                if (isSignedInCustomer) {
                  navigate({ page: 'account' });
                } else {
                  setPendingAfterAuthRoute({ page: 'home' });
                  navigate({ page: 'account', mode: 'register' });
                }
              }}
              className="px-2.5 py-2 rounded-lg bg-[#11245C] hover:bg-[#1B3A8A] text-white text-[11px] font-bold text-center transition-colors"
            >
              {isSignedInCustomer
                ? tr(language, 'My Account', 'আমার অ্যাকাউন্ট')
                : tr(language, 'Register & Save', 'রেজিস্টার ও সেভ করুন')}
            </button>
            <button
              type="button"
              onClick={() => updateStep('2')}
              className="px-2.5 py-2 rounded-lg border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 text-[11px] font-bold text-center transition-colors"
            >
              {tr(language, 'Buy Without Register', 'রেজিস্টার ছাড়াই কিনুন')}
            </button>
          </div>
        </div>
      ) : (
        <div className="relative bg-white text-zinc-900 border-2 border-[#11245C]/25 rounded-xl shadow-2xl p-4 space-y-2.5">
          <button
            type="button"
            onClick={() => updateStep('done')}
            aria-label={tr(language, 'Close', 'বন্ধ করুন')}
            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 flex items-center justify-center text-zinc-600 hover:text-zinc-950 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="pr-8 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#11245C]">
              {tr(language, 'AD 2/2 • 12-HOUR COLLECTION UPDATE', 'অ্যাড ২/২ • ১২ ঘণ্টার মধ্যে আপডেট')}
            </p>
            <h3 className="text-sm font-bold text-zinc-950 leading-snug">
              {tr(language, 'Want Any New Product or Collection?', 'নতুন কিছু নিতে বা কিনতে চান?')}
            </h3>
            <p className="text-[11px] text-zinc-600 leading-relaxed">
              {tr(
                language,
                'Email us what you want to buy—your requested new collection will be updated within 12 hours!',
                'কোনো কিছু নিতে বা নতুন কালেকশন কিনতে চাইলে কী কিনবেন/নিবেন তা লিখে ইমেইল করে পাঠান। ১২ ঘণ্টার মধ্যেই আপডেট দেওয়া হবে!'
              )}
            </p>
          </div>

          <form onSubmit={handleSubmitRequest} className="space-y-2">
            <input
              type="email"
              required
              maxLength={160}
              value={reqEmail}
              onChange={(e) => setReqEmail(e.target.value)}
              placeholder={tr(language, 'Your email *', 'আপনার ইমেইল ঠিকানা *')}
              className="w-full rounded-lg bg-zinc-50 border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[#11245C] focus:outline-none"
            />
            <input
              type="text"
              required
              maxLength={1000}
              value={reqDetails}
              onChange={(e) => setReqDetails(e.target.value)}
              placeholder={tr(language, 'What product/collection do you want? *', 'কী কিনবেন / কী নিবেন লিখুন... *')}
              className="w-full rounded-lg bg-zinc-50 border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-[#11245C] focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={sending}
                className="flex-1 py-2 px-3 rounded-lg bg-[#11245C] hover:bg-[#1B3A8A] disabled:opacity-60 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Send className="w-3 h-3" />
                <span>
                  {sending
                    ? tr(language, 'Sending...', 'পাঠানো হচ্ছে...')
                    : tr(language, 'Send (12h Update)', 'ইমেইল পাঠান (১২ ঘণ্টায়)')}
                </span>
              </button>
              <a
                href={`mailto:${storeContactEmail}?subject=${encodeURIComponent(
                  tr(language, 'New Collection Request (12h Update)', 'নতুন কালেকশন / পণ্য অনুরোধ')
                )}&body=${encodeURIComponent(reqDetails.trim())}`}
                className="px-3 py-2 rounded-lg border border-[#11245C]/30 bg-zinc-50 hover:bg-[#11245C] text-[#11245C] hover:text-white text-[11px] font-bold whitespace-nowrap transition-colors"
              >
                {tr(language, 'Mail App', 'সরাসরি ইমেইল')}
              </a>
            </div>
          </form>
        </div>
      )}
    </aside>
  );
}
