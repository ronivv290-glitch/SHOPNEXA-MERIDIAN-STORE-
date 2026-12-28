import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ShieldCheck, Printer, CheckCircle2, Tag, MapPin, Lock, Copy, Check, X, UserPlus, Clock, RotateCcw, Edit3 } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import type { CustomerAddress, PaymentMethod } from '../types.ts';
import { SmartImage } from './SmartImage.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';
import {
  tr,
  translateOrderStatus,
  translatePaymentStatus,
  translateAddressLabel,
  translatePaymentGatewayName,
  translatePaymentInstructions,
  translateShippingZoneName,
  translateEstimatedDelivery,
  translateApiMessage,
  translateColorName,
  formatDetailedAddress,
} from '../i18n.ts';
import {
  BD_ALL_DIVISIONS,
  getDistrictsByDivision,
  findDistrictData,
  getUpazilasByDistrict,
} from '../utils/bangladeshLocations.ts';
import { getLocalizedProductContent } from '../utils/productText.ts';

const EMPTY_ADDRESS: CustomerAddress = {
  label: 'Home',
  is_default: true,
  full_name: '',
  mobile: '',
  alt_phone: '',
  email: '',
  country: 'Bangladesh',
  division: '',
  district: '',
  upazila: '',
  thana: '',
  post_office: '',
  union_name: '',
  municipality: '',
  city: '',
  village: '',
  area: '',
  road_number: '',
  house_number: '',
  apartment_number: '',
  floor_number: '',
  state_province: '',
  street_address: '',
  postal_code: '',
  landmark: '',
  instructions: '',
};

const CHECKOUT_DRAFT_KEY = 'shopnexa_checkout_draft_v1';
const CHECKOUT_DRAFT_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface CheckoutDraft {
  address?: Partial<CustomerAddress>;
  paymentMethod?: PaymentMethod;
  transactionId?: string;
  couponCode?: string;
  appliedDiscount?: { code: string; amount: number } | null;
  orderNotes?: string;
  saveAddressToAccount?: boolean;
  showOptionalRegisterBox?: boolean;
  scrollY?: number;
  expiresAt?: number;
}

function loadCheckoutDraft(): CheckoutDraft | null {
  try {
    const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CheckoutDraft;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.expiresAt === 'number' && parsed.expiresAt > 0 && Date.now() > parsed.expiresAt) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function hasMeaningfulDraftData(
  address: CustomerAddress,
  transactionId: string,
  couponCode: string,
  orderNotes: string
): boolean {
  return Boolean(
    address.full_name?.trim() ||
      address.mobile?.trim() ||
      address.alt_phone?.trim() ||
      address.division?.trim() ||
      address.district?.trim() ||
      address.upazila?.trim() ||
      address.thana?.trim() ||
      address.area?.trim() ||
      address.village?.trim() ||
      address.street_address?.trim() ||
      address.postal_code?.trim() ||
      address.landmark?.trim() ||
      transactionId.trim() ||
      couponCode.trim() ||
      orderNotes.trim()
  );
}

function formatDraftTimer(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CheckoutView() {
  const {
    language,
    cart,
    user,
    authToken,
    adminToken,
    paymentSettings,
    formatPrice,
    toBaseUsd,
    clearCart,
    refreshStore,
    navigate,
    lastCompletedOrder,
    setLastCompletedOrder,
    showToast,
    setPendingAfterAuthRoute,
  } = useStore();

  const defaultCountry = 'Bangladesh';

  const [initialDraft] = useState<CheckoutDraft | null>(() => loadCheckoutDraft());
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([]);
  const [address, setAddress] = useState<CustomerAddress>(() => {
    const merged: CustomerAddress = {
      ...EMPTY_ADDRESS,
      country: defaultCountry,
      division: '',
      district: '',
      upazila: '',
      full_name: user?.name || '',
      mobile: user?.phone || '',
      email: '',
      ...(initialDraft?.address || {}),
    };
    if ((merged.country || '').trim().toLowerCase() !== 'bangladesh') {
      merged.country = 'Bangladesh';
    }
    if (merged.district) {
      const matchedDist = findDistrictData(merged.district);
      if (matchedDist) {
        merged.district = matchedDist.value;
        if (!merged.division) merged.division = matchedDist.division;
      }
    }
    return merged;
  });
  const [upazilaOtherMode, setUpazilaOtherMode] = useState<boolean>(false);
  const [saveAddressToAccount, setSaveAddressToAccount] = useState<boolean>(
    () => (typeof initialDraft?.saveAddressToAccount === 'boolean' ? initialDraft.saveAddressToAccount : true)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => initialDraft?.paymentMethod || 'cod');
  const [transactionId, setTransactionId] = useState(() => initialDraft?.transactionId || '');
  const [couponCode, setCouponCode] = useState(() => initialDraft?.couponCode || '');
  const [appliedDiscount, setAppliedDiscount] = useState<{ code: string; amount: number } | null>(
    () => initialDraft?.appliedDiscount ?? null
  );
  const [shippingQuote, setShippingQuote] = useState<{
    shipping_charge: number;
    estimated_days: string;
    zone_name: string;
  }>({ shipping_charge: 0, estimated_days: '2–5 Business Days', zone_name: 'Standard' });
  const [orderNotes, setOrderNotes] = useState(() => initialDraft?.orderNotes || '');
  const [submitting, setSubmitting] = useState(false);
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [editingPayNum, setEditingPayNum] = useState(false);
  const [editPayNumValue, setEditPayNumValue] = useState('');
  const [savingPayNum, setSavingPayNum] = useState(false);
  const [trxAiChecking, setTrxAiChecking] = useState(false);
  const [trxAiResult, setTrxAiResult] = useState<{
    verdict: 'likely_valid' | 'suspicious' | 'invalid';
    riskLevel: 'low' | 'medium' | 'high';
    aiUsed: boolean;
    aiError?: string;
    reasonBn: string;
    reasonEn: string;
    manualNoteBn: string;
    manualNoteEn: string;
  } | null>(null);
  const [showOptionalRegisterBox, setShowOptionalRegisterBox] = useState<boolean>(
    () => (typeof initialDraft?.showOptionalRegisterBox === 'boolean' ? initialDraft.showOptionalRegisterBox : true)
  );
  const [draftExpiresAt, setDraftExpiresAt] = useState<number>(() =>
    typeof initialDraft?.expiresAt === 'number' && initialDraft.expiresAt > Date.now() ? initialDraft.expiresAt : 0
  );
  const [draftRemainingMs, setDraftRemainingMs] = useState<number>(() =>
    typeof initialDraft?.expiresAt === 'number' && initialDraft.expiresAt > Date.now()
      ? Math.max(0, initialDraft.expiresAt - Date.now())
      : 0
  );
  const scrollYRef = useRef<number>(typeof initialDraft?.scrollY === 'number' ? initialDraft.scrollY : 0);
  const scrollRestoredRef = useRef(false);

  const clearDraftCompletely = useCallback(
    (resetFields: boolean) => {
      try {
        localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      } catch {
        // ignore storage errors
      }
      setDraftExpiresAt(0);
      setDraftRemainingMs(0);
      scrollYRef.current = 0;
      if (resetFields) {
        setAddress({
          ...EMPTY_ADDRESS,
          country: defaultCountry,
          full_name: user?.name || '',
          mobile: user?.phone || '',
          email: '',
        });
        setPaymentMethod('cod');
        setTransactionId('');
        setCouponCode('');
        setAppliedDiscount(null);
        setOrderNotes('');
        setUpazilaOtherMode(false);
        setSaveAddressToAccount(true);
        setShowOptionalRegisterBox(true);
      }
    },
    [defaultCountry, user?.name, user?.phone]
  );

  // Restore exact scroll position when customer returns to Checkout within 30 minutes
  useEffect(() => {
    if (scrollRestoredRef.current) return;
    if (cart.length === 0) return;
    scrollRestoredRef.current = true;
    const savedY = initialDraft?.scrollY;
    if (typeof savedY === 'number' && savedY > 40) {
      const id = window.setTimeout(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      }, 120);
      return () => window.clearTimeout(id);
    }
  }, [cart.length, initialDraft?.scrollY]);

  // Save draft + 30-minute expiration continuously so customers never lose progress across pages/tabs/reloads
  useEffect(() => {
    const hasData = hasMeaningfulDraftData(address, transactionId, couponCode, orderNotes);
    if (!hasData && draftExpiresAt === 0) return;
    const now = Date.now();
    let activeExpiry = draftExpiresAt;
    if (hasData && (activeExpiry === 0 || activeExpiry <= now)) {
      activeExpiry = now + CHECKOUT_DRAFT_TTL_MS;
      setDraftExpiresAt(activeExpiry);
      setDraftRemainingMs(CHECKOUT_DRAFT_TTL_MS);
    }
    if (activeExpiry <= now) return;
    try {
      const payload: CheckoutDraft = {
        address,
        paymentMethod,
        transactionId,
        couponCode,
        appliedDiscount,
        orderNotes,
        saveAddressToAccount,
        showOptionalRegisterBox,
        scrollY: scrollYRef.current,
        expiresAt: activeExpiry,
      };
      localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    address,
    paymentMethod,
    transactionId,
    couponCode,
    appliedDiscount,
    orderNotes,
    saveAddressToAccount,
    showOptionalRegisterBox,
    draftExpiresAt,
  ]);

  // Persist customer's scroll spot cleanly while filling the checkout form
  useEffect(() => {
    if (draftExpiresAt <= 0 || cart.length === 0) return;
    let timer: number | null = null;
    const onScroll = () => {
      scrollYRef.current = window.scrollY;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try {
          const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
          if (!raw) return;
          const parsed = JSON.parse(raw) as CheckoutDraft;
          if (parsed && typeof parsed.expiresAt === 'number' && parsed.expiresAt > Date.now()) {
            parsed.scrollY = scrollYRef.current;
            localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(parsed));
          }
        } catch {
          // ignore
        }
      }, 250);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [draftExpiresAt, cart.length]);

  // Live 30-minute countdown timer; clears saved draft automatically when time expires
  useEffect(() => {
    if (draftExpiresAt <= 0) return;
    const tick = () => {
      const rem = draftExpiresAt - Date.now();
      if (rem <= 0) {
        clearDraftCompletely(true);
        showToast(
          tr(
            language,
            'Your 30-minute checkout form session expired. Please fill in your details again.',
            '৩০ মিনিট সময় শেষ হওয়ায় আগের চেকআউট ফর্মের তথ্য পরিষ্কার করা হয়েছে। আবার পূরণ করুন।'
          ),
          'info'
        );
        return;
      }
      setDraftRemainingMs(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [draftExpiresAt, clearDraftCompletely, showToast, language]);

  useEffect(() => {
    if (authToken) {
      fetch('/api/addresses', { headers: { Authorization: `Bearer ${authToken}` } })
        .then((r) => (r.ok ? r.json() : []))
        .then((list: CustomerAddress[]) => {
          setSavedAddresses(list);
          const def = list.find((a) => a.is_default) || list[0];
          if (def) {
            setAddress((prev) => {
              const hasTypedInput = Boolean(
                prev.full_name?.trim() ||
                  prev.mobile?.trim() ||
                  prev.district?.trim() ||
                  prev.upazila?.trim() ||
                  prev.area?.trim() ||
                  prev.street_address?.trim()
              );
              return hasTypedInput ? prev : { ...EMPTY_ADDRESS, ...def, country: 'Bangladesh', email: '' };
            });
          }
        })
        .catch(() => {});
    }
  }, [authToken]);

  const getCartItemUnitPrice = (item: (typeof cart)[number]) => {
    const varPrice = item.selected_variation && item.selected_variation.price > 0 ? item.selected_variation.price : 0;
    const sizePrice =
      item.selected_size && item.selected_size.price_override && item.selected_size.price_override > 0
        ? item.selected_size.price_override
        : 0;
    const colorPrice =
      item.selected_color && item.selected_color.price_override && item.selected_color.price_override > 0
        ? item.selected_color.price_override
        : 0;
    const basePrice = item.product.sale_price > 0 ? item.product.sale_price : item.product.selling_price;
    return varPrice || sizePrice || colorPrice || basePrice;
  };

  const subtotal = cart.reduce((sum, item) => {
    const unit = getCartItemUnitPrice(item);
    return sum + toBaseUsd(unit * item.quantity, item.product.currency || 'USD');
  }, 0);

  useEffect(() => {
    fetch('/api/shipping/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        country: address.country,
        district: address.district,
        area: address.area,
        subtotal,
        items: cart.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setShippingQuote(data);
      })
      .catch(() => {});
  }, [address.country, address.district, address.area, subtotal, cart]);

  const isBangladesh = true;

  const availableGateways = paymentSettings.filter((g) => {
    if (!g.is_enabled) return false;
    return ['bkash', 'nagad', 'cod'].includes(g.gateway);
  });

  useEffect(() => {
    if (availableGateways.length > 0 && !availableGateways.some((g) => g.gateway === paymentMethod)) {
      setPaymentMethod(availableGateways[0].gateway);
    }
  }, [isBangladesh, availableGateways, paymentMethod]);

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim()) return;
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: couponCode.trim(), subtotal }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(translateApiMessage(data.error, language) || tr(language, 'Invalid coupon', 'সঠিক কুপন কোড নয়'), 'error');
      setAppliedDiscount(null);
      return;
    }
    setAppliedDiscount({ code: data.code, amount: data.discount_amount });
    showToast(
      tr(language, `Coupon ${data.code} applied`, `কুপন ${data.code} সফলভাবে প্রয়োগ হয়েছে`),
      'success'
    );
  };

  const discountAmount = appliedDiscount ? Math.min(subtotal, appliedDiscount.amount) : 0;
  const finalTotal = Math.max(0, subtotal - discountAmount + shippingQuote.shipping_charge);

  useEffect(() => {
    setTrxAiResult(null);
    setEditingPayNum(false);
  }, [paymentMethod, transactionId]);

  const handleVerifyTrxWithAi = async () => {
    if ((paymentMethod !== 'bkash' && paymentMethod !== 'nagad') || !transactionId.trim() || trxAiChecking) return;
    setTrxAiChecking(true);
    setTrxAiResult(null);
    try {
      const res = await fetch('/api/payments/verify-trx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gateway: paymentMethod,
          transactionId: transactionId.trim(),
          amount: finalTotal,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(
          translateApiMessage(data.error, language) ||
            tr(language, 'Could not verify TrxID right now.', 'এই মুহূর্তে TrxID যাচাই করা যায়নি।'),
          'error'
        );
        return;
      }
      setTrxAiResult(data);
    } catch {
      showToast(tr(language, 'Connection error while checking TrxID.', 'TrxID যাচাই করার সময় সংযোগ সমস্যা হয়েছে।'), 'error');
    } finally {
      setTrxAiChecking(false);
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const ownCartItems = cart.filter((i) => i.product.product_type === 'own');
    const partnerCartItems = cart.filter((i) => i.product.product_type === 'affiliate');
    if (partnerCartItems.length > 0 && ownCartItems.length === 0) {
      const firstPartner = partnerCartItems[0].product;
      if (firstPartner.affiliate_url) {
        window.open(firstPartner.affiliate_url, '_blank', 'noopener,noreferrer');
        showToast(
          tr(
            language,
            'Redirecting to verified trusted partner store...', 
            'যাচাইকৃত বিশ্বস্ত পার্টনার স্টোরে নিয়ে যাওয়া হচ্ছে...'
          ),
          'success'
        );
      }
      return;
    }
    if (ownCartItems.length === 0) {
      showToast(
        tr(
          language,
          'Your cart is empty or contains only partner items.',
          'আপনার কার্ট খালি অথবা শুধুমাত্র পার্টনার পণ্য রয়েছে।'
        ),
        'error'
      );
      return;
    }

    if (!address.full_name.trim() || !address.mobile.trim()) {
      showToast(
        tr(language, 'Please enter your full name and mobile number.', 'অনুগ্রহ করে আপনার পুরো নাম ও মোবাইল নম্বর লিখুন।'),
        'error'
      );
      return;
    }

    if (
      !address.country?.trim() ||
      address.country.trim().toLowerCase() !== 'bangladesh' ||
      !address.division?.trim() ||
      !address.district?.trim() ||
      !address.upazila?.trim()
    ) {
      showToast(
        tr(
          language,
          'Please select Country, Division, District, and Upazila (all 4 top fields are required).',
          'অনুগ্রহ করে দেশ, বিভাগ, জেলা এবং উপজেলা — উপরের ৪টি তথ্যই বাধ্যতামূলকভাবে নির্বাচন করুন।'
        ),
        'error'
      );
      return;
    }

    if ((paymentMethod === 'bkash' || paymentMethod === 'nagad' || paymentMethod === 'international_card') && !transactionId.trim()) {
      showToast(
        tr(
          language,
          'Please enter your payment Transaction ID before confirming.',
          'অর্ডার নিশ্চিত করার আগে পেমেন্ট ট্রানজেকশন আইডি লিখুন।'
        ),
        'error'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (authToken && saveAddressToAccount && !address.id) {
        await fetch('/api/addresses', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(address),
        }).catch(() => {});
      }

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          address: { ...address, country: 'Bangladesh', email: '' },
          payment_method: paymentMethod,
          transaction_id: transactionId.trim(),
          coupon_code: appliedDiscount?.code || '',
          notes: orderNotes,
          items: cart.map((i) => ({
            product_id: i.product_id,
            color_id: i.color_id,
            size_id: i.size_id,
            variation_id: i.variation_id,
            quantity: i.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(translateApiMessage(data.error, language) || tr(language, 'Checkout failed', 'অর্ডার সম্পন্ন করা যায়নি'), 'error');
        return;
      }

      setLastCompletedOrder(data.order);
      clearCart();
      clearDraftCompletely(false);
      await refreshStore(true);
      showToast(
        tr(
          language,
          `Order ${data.order.order_number} placed successfully`,
          `অর্ডার ${data.order.order_number} সফলভাবে সম্পন্ন হয়েছে!`
        ),
        'success'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (lastCompletedOrder && cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 space-y-8 text-zinc-800">
        <div className="border border-[#11245C]/45 bg-white text-zinc-900 p-8 space-y-4">
          <div className="flex items-center gap-3 text-[#11245C]">
            <CheckCircle2 className="w-7 h-7" />
            <div>
              <p className="text-xs font-semibold tracking-[0.2em]">
                {tr(language, 'ORDER CONFIRMATION', 'অর্ডার নিশ্চিতকরণ')}
              </p>
              <h1 className="font-display text-3xl font-semibold text-zinc-900">
                {tr(language, 'Order', 'অর্ডার')} {lastCompletedOrder.order_number}
              </h1>
            </div>
          </div>
          <p className="text-sm text-zinc-600">
            {tr(language, 'Status:', 'অবস্থা:')}{' '}
            <span className="font-semibold text-zinc-900">
              {translateOrderStatus(lastCompletedOrder.order_status, language)}
            </span>{' '}
            · {tr(language, 'Payment:', 'পেমেন্ট:')}{' '}
            <span className="font-semibold text-[#11245C]">
              {translatePaymentGatewayName(lastCompletedOrder.payment_method, lastCompletedOrder.payment_method, language)}
            </span>{' '}
            ({translatePaymentStatus(lastCompletedOrder.payment_status, language)})
          </p>
        </div>

        <div className="border border-zinc-200 p-6 sm:p-8 space-y-6 bg-white text-zinc-800 shadow-lg">
          <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-zinc-900">
                {tr(language, 'Order Invoice', 'অর্ডার ইনভয়েস / রসিদ')}
              </h2>
              <p className="text-xs text-zinc-500 font-mono">{lastCompletedOrder.created_at}</p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 border border-zinc-300 text-zinc-700 text-xs font-semibold flex items-center gap-2 hover:border-[#11245C] hover:bg-[#11245C] hover:text-white transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>{tr(language, 'Print Invoice', 'ইনভয়েস প্রিন্ট করুন')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-[#11245C]">{tr(language, 'Customer', 'ক্রেতার তথ্য')}</p>
              <p className="text-zinc-900">{lastCompletedOrder.customer_name}</p>
              <p className="text-zinc-600">{lastCompletedOrder.customer_phone}</p>
              {lastCompletedOrder.customer_email ? (
                <p className="text-zinc-600">{lastCompletedOrder.customer_email}</p>
              ) : null}
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[#11245C]">{tr(language, 'Delivery Address', 'ডেলিভারির ঠিকানা')}</p>
              <p className="text-zinc-700 leading-relaxed">
                {formatDetailedAddress(lastCompletedOrder.address, language)}
              </p>
              {lastCompletedOrder.address?.landmark && (
                <p className="text-zinc-500">
                  {tr(language, 'Landmark:', 'পরিচিত স্থান:')} {lastCompletedOrder.address.landmark}
                </p>
              )}
              <p className="text-zinc-500">
                {tr(language, 'Estimated Delivery:', 'সম্ভাব্য ডেলিভারি:')} {translateEstimatedDelivery(lastCompletedOrder.estimated_delivery, language)}
              </p>
            </div>
          </div>

          <div className="border-t border-zinc-200 pt-4 space-y-3">
            {lastCompletedOrder.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between text-xs py-2 border-b border-zinc-200">
                <div>
                  <p className="font-semibold text-zinc-900">{item.product_name}</p>
                  <p className="text-zinc-500">
                    {tr(language, 'Qty', 'পরিমাণ')} {item.quantity} ·{' '}
                    {[item.color_name, item.size_label, item.model_name].filter(Boolean).join(' / ')}
                  </p>
                </div>
                <span className="font-mono tabular-nums font-semibold text-zinc-900">{formatPrice(item.line_total)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 text-xs pt-2">
            <div className="flex justify-between text-zinc-600">
              <span>{tr(language, 'Subtotal', 'উপমোট')}</span>
              <span className="font-mono tabular-nums">{formatPrice(lastCompletedOrder.subtotal)}</span>
            </div>
            {lastCompletedOrder.discount_amount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>
                  {tr(language, 'Discount', 'ছাড়')} ({lastCompletedOrder.coupon_code})
                </span>
                <span className="font-mono tabular-nums">-{formatPrice(lastCompletedOrder.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between text-zinc-600">
              <span>{tr(language, 'Shipping', 'ডেলিভারি চার্জ')}</span>
              <span className="font-mono tabular-nums">{formatPrice(lastCompletedOrder.shipping_charge)}</span>
            </div>
            <div className="flex justify-between text-base font-semibold text-zinc-900 pt-2 border-t border-zinc-200">
              <span>{tr(language, 'Final Total', 'সর্বমোট মূল্য')}</span>
              <span className="font-mono tabular-nums text-[#11245C]">{formatPrice(lastCompletedOrder.final_total)}</span>
            </div>
          </div>

          <div className="bg-[#F5F7FA] text-zinc-800 border border-[#11245C]/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-[#11245C]">
                {tr(language, 'BUYER EXCLUSIVE ACCESS', 'ক্রেতা অ্যাপ')}
              </p>
              <p className="text-xs text-zinc-600">
                <BrandWordmark
                  surface="light"
                  text={tr(
                    language,
                    'Download the SHOPNEXA MERIDIAN STORE Buyer App to browse products and track your order in one tap.',
                    'সহজেই পণ্য দেখতে ও অর্ডার ট্র্যাক করতে SHOPNEXA MERIDIAN STORE অ্যাপটি ডাউনলোড করুন।'
                  )}
                />
              </p>
            </div>
            <PWAInstallButton variant="banner" label={tr(language, 'Download SHOPNEXA MERIDIAN STORE App', 'অ্যাপ ডাউনলোড করুন')} />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setLastCompletedOrder(null);
                navigate({ page: 'shop', filter: 'own' });
              }}
              className="px-5 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold transition-colors"
            >
              {tr(language, 'Continue Shopping', 'আরও কেনাকাটা করুন')}
            </button>
            <button
              type="button"
              onClick={() => navigate({ page: 'track', orderNumber: lastCompletedOrder.order_number })}
              className="px-5 py-2.5 border border-zinc-300 hover:border-[#11245C] text-zinc-900 text-xs font-semibold transition-colors"
            >
              {tr(language, 'Track Order', 'অর্ডার ট্র্যাক করুন')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4 text-zinc-800">
        <h1 className="font-display text-3xl font-semibold text-zinc-900">
          {tr(language, 'Direct Checkout', 'সরাসরি চেকআউট')}
        </h1>
        <p className="text-sm text-zinc-500">
          {tr(language, 'Your cart has no direct-selling items to check out.', 'চেকআউট করার জন্য আপনার কার্টে কোনো পণ্য নেই।')}
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'shop', filter: 'own' })}
          className="px-6 py-3 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold transition-colors"
        >
          {tr(language, 'Browse Own Products', 'সকল পণ্য দেখুন')}
        </button>
      </div>
    );
  }

  const selectedGatewayMeta = availableGateways.find((g) => g.gateway === paymentMethod);
  const inputCls =
    'w-full bg-[#F5F7FA] border border-zinc-300 px-3 py-2.5 text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 text-zinc-800">
      <div className="border-b border-zinc-200 pb-6 mb-8 space-y-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-[#11245C]">
            {tr(language, 'DIRECT CHECKOUT', 'সরাসরি অর্ডার ও চেকআউট')}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900 mt-1">
            {tr(language, 'Delivery Address & Payment', 'বিস্তারিত ডেলিভারি ঠিকানা ও পেমেন্ট')}
          </h1>
        </div>
        {draftExpiresAt > 0 && draftRemainingMs > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#11245C]/20 bg-[#F5F7FA] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-[#11245C]">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {tr(
                  language,
                  'Your checkout form progress is auto-saved for 30 minutes—return anytime right where you left off.',
                  'আপনার পূরণ করা তথ্য ৩০ মিনিট পর্যন্ত সেভ থাকবে—যেখানেই যান, ফিরে এলে ঠিক এই অবস্থাতেই পাবেন।'
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono font-bold text-[#11245C] bg-white border border-[#11245C]/25 px-2.5 py-1 rounded">
                {formatDraftTimer(draftRemainingMs)}
              </span>
              <button
                type="button"
                onClick={() => clearDraftCompletely(true)}
                className="inline-flex items-center gap-1 text-zinc-600 hover:text-red-700 font-medium px-2 py-1 border border-zinc-300 bg-white rounded"
              >
                <RotateCcw className="w-3 h-3" />
                {tr(language, 'Clear Form', 'ফর্ম খালি করুন')}
              </button>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left 7 cols: Personal Info, Dynamic Address, Payment */}
        <div className="lg:col-span-7 space-y-8">
          {(!user || !authToken) && showOptionalRegisterBox && (
            <div className="relative border border-[#11245C]/25 bg-white p-5 rounded-xl shadow-sm space-y-3">
              <button
                type="button"
                onClick={() => setShowOptionalRegisterBox(false)}
                aria-label={tr(language, 'Close', 'বন্ধ করুন')}
                className="absolute top-3 right-3 w-7 h-7 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-600 hover:text-zinc-900 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-start gap-3 pr-8">
                <div className="w-9 h-9 rounded-lg bg-[#11245C]/10 text-[#11245C] flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#11245C]">
                    {tr(
                      language,
                      'Buy Without Registering — Or Save Account (Optional)',
                      'রেজিস্টার ছাড়াই কিনুন — অথবা অ্যাকাউন্ট সেভ রাখুন (ঐচ্ছিক)'
                    )}
                  </p>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    {tr(
                      language,
                      'You can complete your order right now as a guest. Want lifetime order history & saved addresses? Register or sign in anytime.',
                      'আপনি এখনই গেস্ট হিসেবে অর্ডার সম্পন্ন করতে পারবেন। আর চাইলে আজীবনের অর্ডার হিস্ট্রি ও ঠিকানা সেভ রাখতে রেজিস্টার বা লগইন করুন।'
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pl-12">
                <button
                  type="button"
                  onClick={() => {
                    setPendingAfterAuthRoute({ page: 'checkout' });
                    navigate({ page: 'account', mode: 'register' });
                  }}
                  className="px-4 py-2 rounded-lg bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold transition-colors"
                >
                  {tr(language, 'Register / Login', 'রেজিস্টার / লগইন')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowOptionalRegisterBox(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 text-xs font-semibold transition-colors"
                >
                  {tr(language, 'Continue as Guest', 'গেস্ট হিসেবে কিনুন')}
                </button>
              </div>
            </div>
          )}
          {savedAddresses.length > 0 && (
            <div className="border border-zinc-200 bg-white p-5 space-y-3 shadow-lg">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                <MapPin className="w-4 h-4 text-[#11245C]" />
                <span>{tr(language, 'Choose Saved Address', 'সংরক্ষিত ঠিকানা বেছে নিন')}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {savedAddresses.map((sa) => (
                  <button
                    key={sa.id}
                    type="button"
                    onClick={() => {
                      const matched = sa.district ? findDistrictData(sa.district) : undefined;
                      setUpazilaOtherMode(false);
                      setAddress({
                        ...EMPTY_ADDRESS,
                        ...sa,
                        country: 'Bangladesh',
                        division: sa.division || matched?.division || '',
                        district: matched ? matched.value : sa.district || '',
                      });
                    }}
                    className={`p-3 border text-left text-xs transition-colors ${
                      address.id === sa.id
                        ? 'border-[#11245C] bg-[#F5F7FA] text-zinc-900'
                        : 'border-zinc-200 bg-[#F5F7FA] text-zinc-600 hover:border-[#11245C]'
                    }`}
                  >
                    <p className="font-semibold text-zinc-900">
                      {translateAddressLabel(sa.label, language)} — {sa.full_name}
                    </p>
                    <p className="text-zinc-500 mt-0.5 line-clamp-2">
                      {formatDetailedAddress(sa, language)}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Personal Information */}
          <div className="border border-zinc-200 bg-white p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#11245C] uppercase tracking-wider">
              {tr(language, '1. Personal Information', '১. ব্যক্তিগত তথ্য')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-zinc-600 mb-1">
                  {tr(language, 'Full Name *', 'সম্পূর্ণ নাম *')}
                </label>
                <input
                  type="text"
                  required
                  value={address.full_name}
                  onChange={(e) => setAddress({ ...address, id: undefined, full_name: e.target.value })}
                  placeholder={tr(language, 'Enter your full name', 'আপনার পুরো নাম লিখুন')}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-600 mb-1">
                  {isBangladesh
                    ? tr(language, 'Mobile Number *', 'মোবাইল নম্বর *')
                    : tr(language, 'Phone Number with Country Code *', 'দেশের কোডসহ ফোন নম্বর *')}
                </label>
                <input
                  type="tel"
                  required
                  value={address.mobile}
                  onChange={(e) => setAddress({ ...address, id: undefined, mobile: e.target.value })}
                  placeholder={isBangladesh ? '01XXXXXXXXX' : '+1 555-0199'}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-zinc-600 mb-1">
                  {tr(language, 'Alternative Phone Number (Optional)', 'বিকল্প মোবাইল নম্বর (যদি থাকে)')}
                </label>
                <input
                  type="tel"
                  value={address.alt_phone}
                  onChange={(e) => setAddress({ ...address, id: undefined, alt_phone: e.target.value })}
                  placeholder={tr(language, 'Optional backup phone', 'বিকল্প নম্বর (যদি থাকে)')}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* Dynamic Delivery Address */}
          <div className="border border-zinc-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#11245C] uppercase tracking-wider">
                {tr(language, '2. Bangladesh Detailed Delivery Address', '২. বাংলাদেশের বিস্তারিত ডেলিভারি ঠিকানা')}
              </h2>
              <span className="border border-[#11245C]/30 px-3 py-1 text-xs font-semibold bg-[#F5F7FA] text-[#11245C]">
                {tr(language, 'Bangladesh Only (Own Products)', 'শুধু বাংলাদেশ (নিজস্ব পণ্য)')}
              </span>
            </div>
            <p className="text-[11px] text-zinc-600 bg-blue-50/70 border border-blue-200 px-3 py-2 rounded">
              {tr(
                language,
                'Our own products ship within Bangladesh only. For worldwide delivery, please browse our Trusted Partner products.',
                'আমাদের নিজস্ব পণ্য শুধু বাংলাদেশে ডেলিভারি দেওয়া হয়। সারা বিশ্বে ডেলিভারির জন্য আমাদের Trusted Partner পণ্য দেখুন।'
              )}
            </p>

            {isBangladesh ? (
              (() => {
                const divisionDistricts = address.division
                  ? getDistrictsByDivision(address.division)
                  : [];
                const districtObj = findDistrictData(address.district);
                const selectedDistrictValue = districtObj ? districtObj.value : address.district;
                const upazilaOptions = selectedDistrictValue
                  ? getUpazilasByDistrict(selectedDistrictValue)
                  : [];
                const upazilaMatchesPreset = upazilaOptions.some(
                  (u) =>
                    u.value.toLowerCase() === (address.upazila || '').trim().toLowerCase() ||
                    u.en.toLowerCase() === (address.upazila || '').trim().toLowerCase() ||
                    u.bn === (address.upazila || '').trim()
                );
                const selectUpazilaValue = upazilaOtherMode
                  ? '__OTHER__'
                  : upazilaMatchesPreset
                  ? upazilaOptions.find(
                      (u) =>
                        u.value.toLowerCase() === (address.upazila || '').trim().toLowerCase() ||
                        u.en.toLowerCase() === (address.upazila || '').trim().toLowerCase() ||
                        u.bn === (address.upazila || '').trim()
                    )?.value || ''
                  : address.upazila
                  ? '__OTHER__'
                  : '';

                return (
                  <div className="space-y-4">
                    {/* Top 4 Mandatory Cascading Dropdowns */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs p-3.5 rounded-lg bg-[#F5F7FA] border border-[#11245C]/15">
                      <div>
                        <label className="block font-semibold text-[#11245C] mb-1">
                          {tr(language, 'Country *', 'দেশ *')}
                        </label>
                        <select
                          required
                          value={address.country}
                          onChange={(e) => {
                            const nextCountry = e.target.value;
                            setAddress({
                              ...address,
                              id: undefined,
                              country: nextCountry,
                              division: nextCountry ? address.division : '',
                              district: nextCountry ? address.district : '',
                              upazila: nextCountry ? address.upazila : '',
                            });
                            if (!nextCountry) setUpazilaOtherMode(false);
                          }}
                          className={inputCls}
                        >
                          <option value="" className="bg-white text-zinc-500">
                            {tr(language, 'Select Country', 'দেশ নির্বাচন করুন')}
                          </option>
                          <option value="Bangladesh" className="bg-white text-zinc-900">
                            {tr(language, 'Bangladesh (Own Products)', 'বাংলাদেশ (নিজস্ব পণ্য)')}
                          </option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#11245C] mb-1">
                          {tr(language, 'Division *', 'বিভাগ *')}
                        </label>
                        <select
                          required
                          disabled={!address.country}
                          value={address.division}
                          onChange={(e) => {
                            setUpazilaOtherMode(false);
                            setAddress({
                              ...address,
                              id: undefined,
                              division: e.target.value,
                              district: '',
                              upazila: '',
                            });
                          }}
                          className={`${inputCls} disabled:opacity-60 disabled:cursor-not-allowed`}
                        >
                          <option value="" className="bg-white text-zinc-500">
                            {tr(language, 'Select Division', 'বিভাগ নির্বাচন করুন')}
                          </option>
                          {BD_ALL_DIVISIONS.map((d) => (
                            <option key={d.value} value={d.value} className="bg-white text-zinc-900">
                              {language === 'bn' ? `${d.bn} (${d.value})` : `${d.en} (${d.bn})`}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#11245C] mb-1">
                          {tr(language, 'District *', 'জেলা *')}
                        </label>
                        <select
                          required
                          disabled={!address.division}
                          value={selectedDistrictValue}
                          onChange={(e) => {
                            setUpazilaOtherMode(false);
                            setAddress({
                              ...address,
                              id: undefined,
                              district: e.target.value,
                              upazila: '',
                            });
                          }}
                          className={`${inputCls} disabled:opacity-60 disabled:cursor-not-allowed`}
                        >
                          <option value="" className="bg-white text-zinc-500">
                            {!address.division
                              ? tr(language, 'Select division first', 'আগে বিভাগ নির্বাচন করুন')
                              : tr(language, 'Select District', 'জেলা নির্বাচন করুন')}
                          </option>
                          {divisionDistricts.map((d) => (
                            <option key={d.value} value={d.value} className="bg-white text-zinc-900">
                              {language === 'bn' ? `${d.bn} (${d.en})` : `${d.en} (${d.bn})`}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#11245C] mb-1">
                          {tr(language, 'Upazila *', 'উপজেলা *')}
                        </label>
                        <select
                          required
                          disabled={!address.district}
                          value={selectUpazilaValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__OTHER__') {
                              setUpazilaOtherMode(true);
                              setAddress({ ...address, id: undefined, upazila: '' });
                            } else {
                              setUpazilaOtherMode(false);
                              setAddress({ ...address, id: undefined, upazila: val });
                            }
                          }}
                          className={`${inputCls} disabled:opacity-60 disabled:cursor-not-allowed`}
                        >
                          <option value="" className="bg-white text-zinc-500">
                            {!address.district
                              ? tr(language, 'Select district first', 'আগে জেলা নির্বাচন করুন')
                              : tr(language, 'Select Upazila', 'উপজেলা নির্বাচন করুন')}
                          </option>
                          {upazilaOptions.map((u) => (
                            <option key={u.value} value={u.value} className="bg-white text-zinc-900">
                              {language === 'bn' ? `${u.bn} (${u.en})` : `${u.en} (${u.bn})`}
                            </option>
                          ))}
                          {address.district && (
                            <option value="__OTHER__" className="bg-white text-[#11245C] font-semibold">
                              {tr(language, 'Other (Type manually)', 'অন্যান্য (নিজে লিখুন)')}
                            </option>
                          )}
                        </select>
                        {selectUpazilaValue === '__OTHER__' && (
                          <input
                            type="text"
                            required
                            value={address.upazila}
                            onChange={(e) => setAddress({ ...address, id: undefined, upazila: e.target.value })}
                            placeholder={tr(language, 'Type your Upazila name', 'আপনার উপজেলার নাম লিখুন')}
                            className={`${inputCls} mt-2`}
                          />
                        )}
                      </div>
                    </div>

                    <p className="text-[11px] text-zinc-500">
                      {tr(
                        language,
                        'Top 4 fields (Country, Division, District, Upazila) are mandatory. Everything below is optional — whatever you type will be saved exactly as written.',
                        'উপরের ৪টি তথ্য (দেশ, বিভাগ, জেলা, উপজেলা) বাধ্যতামূলক। নিচের সব তথ্য ঐচ্ছিক — আপনি যা লিখবেন ঠিক তা-ই সেভ হবে।'
                      )}
                    </p>

                    {/* All Optional Free-Text Fields Below */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                      <div>
                        <label className="block font-medium text-zinc-600 mb-1">
                          {tr(language, 'Thana / Police Station', 'থানা')}
                        </label>
                  <input
                    type="text"
                    value={address.thana}
                    onChange={(e) => setAddress({ ...address, id: undefined, thana: e.target.value })}
                    placeholder={tr(language, 'e.g. Kotwali, Mirpur', 'যেমন: কোতোয়ালী, মিরপুর')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Post Office', 'ডাকঘর')}
                  </label>
                  <input
                    type="text"
                    value={address.post_office || ''}
                    onChange={(e) => setAddress({ ...address, id: undefined, post_office: e.target.value })}
                    placeholder={tr(language, 'Post Office name', 'ডাকঘরের নাম লিখুন')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Postal Code', 'পোস্টাল কোড')}
                  </label>
                  <input
                    type="text"
                    value={address.postal_code}
                    onChange={(e) => setAddress({ ...address, id: undefined, postal_code: e.target.value })}
                    placeholder={tr(language, 'e.g. 5400', 'যেমন: ৫৪০০')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Union', 'ইউনিয়ন')}
                  </label>
                  <input
                    type="text"
                    value={address.union_name}
                    onChange={(e) => setAddress({ ...address, id: undefined, union_name: e.target.value })}
                    placeholder={tr(language, 'Union name', 'ইউনিয়নের নাম')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Municipality / Pourashava', 'পৌরসভা / সিটি কর্পোরেশন')}
                  </label>
                  <input
                    type="text"
                    value={address.municipality}
                    onChange={(e) => setAddress({ ...address, id: undefined, municipality: e.target.value })}
                    placeholder={tr(language, 'Municipality / Ward', 'পৌরসভা / ওয়ার্ড নং')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'City / Town', 'শহর / নগরী')}
                  </label>
                  <input
                    type="text"
                    value={address.city}
                    onChange={(e) => setAddress({ ...address, id: undefined, city: e.target.value })}
                    placeholder={tr(language, 'City or town name', 'শহরের নাম')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Village / Mohalla', 'গ্রাম / মহল্লা / পাড়া')}
                  </label>
                  <input
                    type="text"
                    value={address.village}
                    onChange={(e) => setAddress({ ...address, id: undefined, village: e.target.value })}
                    placeholder={tr(language, 'Village or para name', 'গ্রাম বা পাড়ার নাম')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Area / Sector / Bazar', 'এলাকা / সেক্টর / বাজার')}
                  </label>
                  <input
                    type="text"
                    value={address.area}
                    onChange={(e) => setAddress({ ...address, id: undefined, area: e.target.value })}
                    placeholder={tr(language, 'e.g. Jahaj Company More, Gulshan-2', 'যেমন: জাহাজ কোম্পানি মোড়, গুলশান-২')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Road Number / Name', 'রোড / সড়ক নং')}
                  </label>
                  <input
                    type="text"
                    value={address.road_number}
                    onChange={(e) => setAddress({ ...address, id: undefined, road_number: e.target.value })}
                    placeholder={tr(language, 'e.g. Road 04', 'যেমন: রোড ০৪')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'House Number / Name', 'বাড়ি নং / নাম')}
                  </label>
                  <input
                    type="text"
                    value={address.house_number}
                    onChange={(e) => setAddress({ ...address, id: undefined, house_number: e.target.value })}
                    placeholder={tr(language, 'e.g. House 12', 'যেমন: বাড়ি ১২')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Apartment / Flat No.', 'ফ্ল্যাট / বাসা নং')}
                  </label>
                  <input
                    type="text"
                    value={address.apartment_number}
                    onChange={(e) => setAddress({ ...address, id: undefined, apartment_number: e.target.value })}
                    placeholder={tr(language, 'e.g. Flat 3B', 'যেমন: ফ্ল্যাট ৩বি')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Floor Number', 'তলা / ফ্লোর নং')}
                  </label>
                  <input
                    type="text"
                    value={address.floor_number}
                    onChange={(e) => setAddress({ ...address, id: undefined, floor_number: e.target.value })}
                    placeholder={tr(language, 'e.g. 3rd Floor', 'যেমন: ৩য় তলা')}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Full Street / Additional Details', 'সম্পূর্ণ ঠিকানা (বিস্তারিত)')}
                  </label>
                  <input
                    type="text"
                    value={address.street_address}
                    onChange={(e) => setAddress({ ...address, id: undefined, street_address: e.target.value })}
                    placeholder={tr(language, 'Full house/village/lane details', 'বাড়ি, পাড়া ও রাস্তার বিস্তারিত বিবরণ')}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Nearby Landmark', 'নিকটস্থ পরিচিত স্থান')}
                  </label>
                  <input
                    type="text"
                    value={address.landmark}
                    onChange={(e) => setAddress({ ...address, id: undefined, landmark: e.target.value })}
                    placeholder={tr(language, 'e.g. Beside Central Mosque / School', 'যেমন: স্কুল বা মসজিদের পাশে')}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Additional Delivery Instructions', 'ডেলিভারির জন্য বিশেষ নির্দেশনা')}
                  </label>
                  <textarea
                    rows={2}
                    value={address.instructions}
                    onChange={(e) => setAddress({ ...address, id: undefined, instructions: e.target.value })}
                    placeholder={tr(language, 'e.g. Call before arrival, deliver after 4 PM', 'যেমন: পৌঁছানোর আগে কল দিবেন')}
                    className={inputCls}
                  />
                </div>
              </div>
                  </div>
                );
              })()
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'State / Province / Region', 'স্টেট / প্রদেশ')}
                  </label>
                  <input
                    type="text"
                    value={address.state_province}
                    onChange={(e) => setAddress({ ...address, id: undefined, state_province: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'City', 'শহর')}
                  </label>
                  <input
                    type="text"
                    value={address.city}
                    onChange={(e) => setAddress({ ...address, id: undefined, city: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'District (if applicable)', 'জেলা (যদি থাকে)')}
                  </label>
                  <input
                    type="text"
                    value={address.district}
                    onChange={(e) => setAddress({ ...address, id: undefined, district: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Postal / ZIP Code', 'পোস্টাল / জিপ কোড')}
                  </label>
                  <input
                    type="text"
                    value={address.postal_code}
                    onChange={(e) => setAddress({ ...address, id: undefined, postal_code: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Street Address', 'বিস্তারিত সড়ক ঠিকানা')}
                  </label>
                  <input
                    type="text"
                    value={address.street_address}
                    onChange={(e) => setAddress({ ...address, id: undefined, street_address: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'House / Apartment Number', 'বাড়ি / অ্যাপার্টমেন্ট নং')}
                  </label>
                  <input
                    type="text"
                    value={address.apartment_number}
                    onChange={(e) => setAddress({ ...address, id: undefined, apartment_number: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block font-medium text-zinc-600 mb-1">
                    {tr(language, 'Delivery Instructions', 'ডেলিভারি নির্দেশনা')}
                  </label>
                  <input
                    type="text"
                    value={address.instructions}
                    onChange={(e) => setAddress({ ...address, id: undefined, instructions: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            )}

            {authToken && !address.id && (
              <label className="flex items-center gap-2 text-xs text-zinc-600 pt-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAddressToAccount}
                  onChange={(e) => setSaveAddressToAccount(e.target.checked)}
                  className="accent-[#11245C]"
                />
                <span>
                  <BrandWordmark surface="light" text={tr(language, 'Save this delivery address to my SHOPNEXA MERIDIAN STORE account', 'ভবিষ্যতের জন্য এই ঠিকানাটি অ্যাকাউন্টে সংরক্ষণ করুন')} />
                </span>
              </label>
            )}
          </div>

          {/* Payment Method Selection */}
          <div className="border border-zinc-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#11245C] uppercase tracking-wider">
                {tr(language, '3. Payment Method', '৩. পেমেন্ট মাধ্যম')}
              </h2>
              <span className="text-xs text-zinc-500 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-[#11245C]" />
                <span>{tr(language, 'No PIN or OTP collected', 'কোনো পিন বা ওটিপি নেওয়া হয় না')}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {availableGateways.map((gw) => (
                <button
                  key={gw.gateway}
                  type="button"
                  onClick={() => setPaymentMethod(gw.gateway)}
                  className={`p-3.5 border text-left text-xs transition-colors ${
                    paymentMethod === gw.gateway
                      ? 'border-[#11245C] bg-[#11245C] text-white'
                      : 'border-zinc-300 bg-[#F5F7FA] text-zinc-800 hover:border-[#11245C]'
                  }`}
                >
                  <p className="font-semibold">{translatePaymentGatewayName(gw.gateway, gw.display_name, language)}</p>
                  <p className={`text-[11px] mt-1 ${paymentMethod === gw.gateway ? 'text-white/85 font-medium' : 'text-zinc-500'}`}>
                    {gw.gateway === 'cod'
                      ? tr(language, 'Pay on delivery', 'পণ্য হাতে পেয়ে টাকা দিন')
                      : tr(language, 'Send Money + AI TrxID Check', 'সেন্ড মানি + AI TrxID যাচাই')}
                  </p>
                </button>
              ))}
            </div>

            {selectedGatewayMeta && (
              <div className="bg-[#F5F7FA] border border-zinc-200 p-4 space-y-3 text-xs">
                <p className="text-zinc-600 leading-relaxed">
                  {translatePaymentInstructions(
                    selectedGatewayMeta.gateway,
                    selectedGatewayMeta.instructions,
                    selectedGatewayMeta.merchant_number,
                    language
                  )}
                </p>
                {selectedGatewayMeta.merchant_number && (
                  <div className="bg-white text-zinc-800 border border-[#11245C]/30 px-4 py-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-[#11245C] font-semibold">
                          {translatePaymentGatewayName(selectedGatewayMeta.gateway, selectedGatewayMeta.display_name, language)}{' '}
                          {tr(language, 'Number', 'নম্বর')}
                        </p>
                        <p className="font-mono text-base font-semibold tracking-wider mt-0.5 text-zinc-900">
                          {selectedGatewayMeta.merchant_number}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {adminToken && (paymentMethod === 'bkash' || paymentMethod === 'nagad') && !editingPayNum && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditPayNumValue(selectedGatewayMeta.merchant_number || '');
                              setEditingPayNum(true);
                            }}
                            className="px-3 py-1.5 border border-[#11245C] text-[#11245C] hover:bg-[#F5F7FA] font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{tr(language, 'Edit Number', 'নম্বর এডিট')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(selectedGatewayMeta.merchant_number);
                            setCopiedWallet(true);
                            showToast(tr(language, 'Payment number copied', 'পেমেন্ট নম্বর কপি হয়েছে'), 'success');
                            setTimeout(() => setCopiedWallet(false), 2000);
                          }}
                          className="px-3 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          {copiedWallet ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedWallet ? tr(language, 'Copied', 'কপি হয়েছে') : tr(language, 'Copy Number', 'নম্বর কপি করুন')}</span>
                        </button>
                      </div>
                    </div>
                    {adminToken && editingPayNum && (paymentMethod === 'bkash' || paymentMethod === 'nagad') && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-200">
                        <input
                          type="tel"
                          inputMode="tel"
                          autoFocus
                          value={editPayNumValue}
                          onChange={(e) => setEditPayNumValue(e.target.value)}
                          placeholder="01360054377"
                          className="flex-1 border border-[#11245C] bg-white text-zinc-900 px-3 py-2 font-mono text-sm font-semibold focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={savingPayNum}
                            onClick={async () => {
                              const cleanNum = editPayNumValue.replace(/[\s-]+/g, '').trim();
                              if (!/^\+?\d{8,15}$/.test(cleanNum)) {
                                showToast(
                                  tr(language, 'Enter a valid payment number', 'সঠিক পেমেন্ট নম্বর লিখুন (যেমন: 01360054377)'),
                                  'error'
                                );
                                return;
                              }
                              setSavingPayNum(true);
                              try {
                                const res = await fetch(`/api/admin/payments/${selectedGatewayMeta.gateway}`, {
                                  method: 'PUT',
                                  credentials: 'include',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    'X-Requested-With': 'XMLHttpRequest',
                                    Authorization: `Bearer ${adminToken}`,
                                  },
                                  body: JSON.stringify({
                                    ...selectedGatewayMeta,
                                    merchant_number: cleanNum,
                                    instructions: (selectedGatewayMeta.instructions || '').replace(
                                      /\b01\d{9}\b/g,
                                      cleanNum
                                    ),
                                  }),
                                });
                                const d = await res.json().catch(() => ({}));
                                if (!res.ok) {
                                  showToast(
                                    translateApiMessage(d.error, language) ||
                                      tr(language, 'Failed to update number', 'নম্বর আপডেট করা যায়নি'),
                                    'error'
                                  );
                                  return;
                                }
                                await refreshStore(true);
                                setEditingPayNum(false);
                                showToast(
                                  tr(
                                    language,
                                    `Payment number updated to ${cleanNum}`,
                                    `পেমেন্ট নম্বর আপডেট হয়েছে: ${cleanNum}`
                                  ),
                                  'success'
                                );
                              } finally {
                                setSavingPayNum(false);
                              }
                            }}
                            className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white font-semibold transition-colors"
                          >
                            {savingPayNum
                              ? tr(language, 'Saving...', 'সেভ হচ্ছে...')
                              : tr(language, 'Save', 'সেভ করুন')}
                          </button>
                          <button
                            type="button"
                            disabled={savingPayNum}
                            onClick={() => setEditingPayNum(false)}
                            className="px-3 py-2 border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 font-semibold transition-colors"
                          >
                            {tr(language, 'Cancel', 'বাতিল')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {(paymentMethod === 'bkash' || paymentMethod === 'nagad') && (
                  <div className="space-y-2.5">
                    <label className="block font-semibold text-zinc-900">
                      {tr(language, 'Send Money Transaction ID (TrxID) *', 'সেন্ড মানি ট্রানজেকশন আইডি (TrxID) *')}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={transactionId}
                        onChange={(e) => setTransactionId(e.target.value)}
                        placeholder={
                          paymentMethod === 'bkash'
                            ? tr(language, 'Enter bKash Send Money TrxID (never PIN/OTP)', 'বিকাশ সেন্ড মানি TrxID লিখুন (পিন/ওটিপি দেবেন না)')
                            : tr(language, 'Enter Nagad Send Money TrxID (never PIN/OTP)', 'নগদ সেন্ড মানি TrxID লিখুন (পিন/ওটিপি দেবেন না)')
                        }
                        className="flex-1 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2.5 font-mono text-xs focus:border-[#11245C] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleVerifyTrxWithAi()}
                        disabled={trxAiChecking || !transactionId.trim()}
                        className="px-4 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {trxAiChecking
                            ? tr(language, 'Checking...', 'যাচাই হচ্ছে...')
                            : tr(language, 'Verify TrxID with AI', 'AI দিয়ে TrxID যাচাই করুন')}
                        </span>
                      </button>
                    </div>

                    {trxAiResult && (
                      <div
                        className={`p-3 border text-xs space-y-1 ${
                          trxAiResult.verdict === 'likely_valid'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : trxAiResult.verdict === 'suspicious'
                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                            : 'border-red-300 bg-red-50 text-red-900'
                        }`}
                      >
                        <p className="font-semibold">
                          {trxAiResult.verdict === 'likely_valid'
                            ? tr(language, 'TrxID Format Verified', 'TrxID ফরম্যাট সঠিক আছে')
                            : trxAiResult.verdict === 'suspicious'
                            ? tr(language, 'Suspicious TrxID Pattern', 'সন্দেহজনক TrxID')
                            : tr(language, 'Invalid TrxID', 'অবৈধ TrxID')}
                          {trxAiResult.aiUsed ? ' • Gemini AI' : ''}
                        </p>
                        <p>{language === 'bn' ? trxAiResult.reasonBn : trxAiResult.reasonEn}</p>
                        <p className="text-[11px] opacity-85">
                          {language === 'bn' ? trxAiResult.manualNoteBn : trxAiResult.manualNoteEn}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="text-xs">
              <label className="block font-medium text-zinc-700 mb-1">
                {tr(language, 'Order Notes (Optional)', 'অর্ডার নোট (ঐচ্ছিক)')}
              </label>
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder={tr(language, 'Any special request for fulfillment', 'প্যাকিং বা ডেলিভারি নিয়ে কোনো বিশেষ অনুরোধ')}
                className={inputCls}
              />
            </div>
          </div>
        </div>

        {/* Right 5 cols: Complete Order Summary */}
        <div className="lg:col-span-5">
          <div className="border border-zinc-200 bg-white p-6 space-y-5 sticky top-24">
            <h2 className="font-display text-2xl font-bold text-zinc-900">
              {tr(language, 'Order Summary', 'অর্ডার সারাংশ')}
            </h2>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {cart.map((item) => {
                const unitPrice = getCartItemUnitPrice(item);
                const localizedTitle = getLocalizedProductContent(item.product, language).name;
                return (
                  <div key={item.id} className="flex gap-3 pb-3 border-b border-zinc-200 text-xs">
                    <div className="w-14 h-14 bg-white border border-zinc-300 shrink-0 overflow-hidden">
                      <SmartImage
                        src={item.selected_variation?.image_url || item.selected_color?.images?.[0] || item.product.images[0]}
                        alt={localizedTitle}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-zinc-900 line-clamp-1">{localizedTitle}</p>
                      <p className="text-zinc-500 mt-0.5">
                        {[
                          item.selected_color?.name ? translateColorName(item.selected_color.name, language) : '',
                          item.selected_size?.label,
                          item.selected_variation?.model_name,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p className="font-mono text-zinc-500 mt-0.5">
                        {item.quantity} × {formatPrice(unitPrice, item.product.currency || 'USD')}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[#11245C]">
                      {formatPrice(unitPrice * item.quantity, item.product.currency || 'USD')}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Coupon */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-zinc-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder={tr(language, 'Coupon code', 'কুপন কোড লিখুন')}
                  className="w-full bg-[#F5F7FA] border border-zinc-300 text-zinc-900 placeholder:text-zinc-400 pl-8 pr-3 py-2 text-xs focus:border-[#11245C] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={(e) => void handleApplyCoupon(e)}
                className="px-4 py-2 bg-[#F5F7FA] border border-zinc-300 hover:border-[#11245C] text-zinc-900 text-xs font-semibold transition-colors"
              >
                {tr(language, 'Apply', 'প্রয়োগ করুন')}
              </button>
            </div>

            <div className="space-y-2 text-xs border-t border-zinc-200 pt-4">
              <div className="flex justify-between text-zinc-600">
                <span>{tr(language, 'Subtotal', 'উপমোট')}</span>
                <span className="font-mono tabular-nums">{formatPrice(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>
                    {tr(language, 'Discount', 'ছাড়')} ({appliedDiscount?.code})
                  </span>
                  <span className="font-mono tabular-nums">-{formatPrice(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-600">
                <span>
                  {tr(language, 'Shipping', 'ডেলিভারি চার্জ')} ({translateShippingZoneName(shippingQuote.zone_name, language)})
                </span>
                <span className="font-mono tabular-nums">
                  {shippingQuote.shipping_charge === 0
                    ? tr(language, 'Free', 'ফ্রি')
                    : formatPrice(shippingQuote.shipping_charge)}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>{tr(language, 'Tax', 'ট্যাক্স / ভ্যাট')}</span>
                <span className="font-mono tabular-nums">{formatPrice(0)}</span>
              </div>
              <div className="flex justify-between text-base font-semibold text-zinc-900 pt-3 border-t border-zinc-200">
                <span>{tr(language, 'Final Total', 'সর্বমোট মূল্য')}</span>
                <span className="font-mono tabular-nums text-[#11245C]">{formatPrice(finalTotal)}</span>
              </div>
              <p className="text-[11px] text-zinc-500">
                {tr(language, 'Estimated Delivery:', 'সম্ভাব্য ডেলিভারি সময়:')} {translateEstimatedDelivery(shippingQuote.estimated_days, language)}
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold tracking-wide flex items-center justify-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {submitting
                  ? tr(language, 'Confirming Order...', 'অর্ডার নিশ্চিত হচ্ছে...')
                  : tr(language, 'Confirm & Place Direct Order', 'অর্ডার নিশ্চিত করুন')}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

