import React, { useState, useEffect } from 'react';
import { Search, Truck, ExternalLink, MapPin, AlertTriangle, Package } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { SmartImage } from './SmartImage.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';
import {
  tr,
  translateOrderStatus,
  translatePaymentStatus,
  translatePaymentGatewayName,
  translateEstimatedDelivery,
  translateCourierName,
  translateApiMessage,
  formatDetailedAddress,
} from '../i18n.ts';

export function OrderTrackingView({ initialOrderNumber = '' }: { initialOrderNumber?: string }) {
  const { language, formatPrice, markBuyerVerified, lastCompletedOrder } = useStore();
  const [query, setQuery] = useState(initialOrderNumber);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const lookupOrder = async (num: string) => {
    if (!num.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(num.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setResult(null);
        setError(
          res.status === 404
            ? tr(language, 'No order found matching that Order ID.', 'এই অর্ডার আইডি দিয়ে কোনো অর্ডার খুঁজে পাওয়া যায়নি।')
            : translateApiMessage(data.error, language) || tr(language, 'Unable to fetch order status.', 'অর্ডারের তথ্য লোড করা যায়নি।')
        );
        return;
      }
      setResult(data);
      markBuyerVerified();
    } catch {
      setResult(null);
      setError(tr(language, 'Network error while looking up order.', 'ইন্টারনেট সমস্যার কারণে অর্ডার খোঁজা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber) {
      setQuery(initialOrderNumber);
      void lookupOrder(initialOrderNumber);
    }
  }, [initialOrderNumber]);

  const STATUS_STEPS = ['Pending', 'Confirmed', 'Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered'];
  const isTerminalIssue = result && ['Cancelled', 'Returned', 'Refunded'].includes(result.order_status);
  const destinationText = result?.delivery_destination
    ? formatDetailedAddress(result.delivery_destination, language)
    : '';

  return (
    <div className="max-w-3xl mx-auto px-4 py-14 space-y-8 text-zinc-800">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#11245C]">
          {tr(language, 'LOGISTICS & FULFILLMENT', 'ডেলিভারি ও অর্ডার ট্র্যাকিং')}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900">
          <BrandWordmark surface="light" text={tr(language, 'Track Your SHOPNEXA MERIDIAN STORE Order', 'আপনার অর্ডার লাইভ ট্র্যাক করুন')} />
        </h1>
        <p className="text-xs sm:text-sm text-zinc-700 leading-relaxed">
          {tr(
            language,
            'Enter your unique Order ID (e.g., SNX-...) to view live fulfillment, delivery destination, and courier status.',
            'আপনার অর্ডার নম্বর লিখে ডেলিভারি ও কুরিয়ারের সর্বশেষ অবস্থান দেখুন।'
          )}
        </p>
      </div>

      {lastCompletedOrder && result?.order_number !== lastCompletedOrder.order_number && (
        <div className="border border-[#11245C]/30 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#11245C]" />
            <span className="text-zinc-600">
              {tr(language, 'Your recent order:', 'আপনার সাম্প্রতিক অর্ডার:')}{' '}
              <strong className="font-mono text-zinc-900">{lastCompletedOrder.order_number}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setQuery(lastCompletedOrder.order_number);
              void lookupOrder(lastCompletedOrder.order_number);
            }}
            className="px-3 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
          >
            {tr(language, 'Track Now', 'এখনই ট্র্যাক করুন')}
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void lookupOrder(query);
        }}
        className="flex border border-zinc-200 bg-white focus-within:border-[#11245C]"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr(language, 'Enter Order ID (SNX-...)', 'অর্ডার নম্বর লিখুন...')}
          className="flex-1 bg-transparent px-4 py-3 text-sm font-mono text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-3 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? tr(language, 'Searching...', 'খোঁজা হচ্ছে...') : tr(language, 'Track Order', 'অর্ডার ট্র্যাক করুন')}</span>
        </button>
      </form>

      {error && <div className="border border-red-200 bg-red-50 text-red-700 p-4 text-xs">{error}</div>}

      {result && (
        <div className="border border-zinc-200 p-6 space-y-6 bg-white shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-4">
            <div>
              <p className="text-xs text-zinc-600">{tr(language, 'Order ID', 'অর্ডার আইডি')}</p>
              <p className="font-mono text-lg font-semibold text-zinc-900">{result.order_number}</p>
              {result.created_at && (
                <p className="text-[11px] text-zinc-600 font-mono mt-0.5">
                  {tr(language, 'Placed:', 'তারিখ:')} {String(result.created_at).slice(0, 16)}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs text-zinc-600">{tr(language, 'Current Status', 'বর্তমান অবস্থা')}</p>
              <p className={`text-sm font-semibold ${isTerminalIssue ? 'text-red-700' : 'text-[#11245C]'}`}>
                {translateOrderStatus(result.order_status, language)}
              </p>
              {result.estimated_delivery && !isTerminalIssue && (
                <p className="text-[11px] text-zinc-600 mt-0.5">
                  {tr(language, 'Est. Delivery:', 'সম্ভাব্য ডেলিভারি:')} {translateEstimatedDelivery(result.estimated_delivery, language)}
                </p>
              )}
            </div>
          </div>

          {isTerminalIssue ? (
            <div className="border border-red-200 bg-red-50 p-4 flex items-center gap-3 text-xs text-red-800">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0" />
              <div>
                <p className="font-semibold text-red-900">
                  {translateOrderStatus(result.order_status, language)}
                </p>
                <p className="text-red-700 mt-0.5">
                  {tr(
                    language,
                    'If you have questions about this order, please contact support via Telegram.',
                    'এই অর্ডার সম্পর্কে কোনো প্রশ্ন থাকলে আমাদের টেলিগ্রাম সাপোর্টে যোগাযোগ করুন।'
                  )}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-[11px]">
              {STATUS_STEPS.map((st, idx) => {
                const currentIdx = STATUS_STEPS.indexOf(result.order_status);
                const active = currentIdx >= idx;
                return (
                  <div
                    key={st}
                    className={`p-2 border text-center font-medium ${
                      active ? 'border-[#11245C] bg-[#11245C]/10 text-[#11245C]' : 'border-zinc-200 bg-[#F5F7FA] text-zinc-600'
                    }`}
                  >
                    {translateOrderStatus(st, language)}
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs bg-[#F5F7FA] p-4 border border-zinc-200">
            <div>
              <p className="text-zinc-600">{tr(language, 'Courier Service', 'কুরিয়ার সার্ভিস')}</p>
              <p className="font-semibold text-zinc-900 flex items-center gap-1 mt-0.5">
                <Truck className="w-3.5 h-3.5 text-[#11245C]" />
                <span>{translateCourierName(result.courier_name, language) || tr(language, 'Awaiting Dispatch', 'পাঠানোর অপেক্ষায়')}</span>
              </p>
            </div>
            <div>
              <p className="text-zinc-600">{tr(language, 'Tracking Number', 'ট্র্যাকিং নম্বর')}</p>
              <p className="font-mono font-semibold text-zinc-900 mt-0.5">
                {result.tracking_number || tr(language, 'Not assigned yet', 'এখনো যুক্ত হয়নি')}
              </p>
              {result.courier_tracking_url && (
                <a
                  href={result.courier_tracking_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#11245C] hover:underline mt-1"
                >
                  <span>{tr(language, 'Open Courier Live Tracking', 'কুরিয়ার লাইভ ট্র্যাকিং দেখুন')}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <div>
              <p className="text-zinc-600">{tr(language, 'Payment', 'পেমেন্ট')}</p>
              <p className="font-semibold text-zinc-900 mt-0.5">
                {translatePaymentGatewayName(result.payment_method, result.payment_method, language)} ({translatePaymentStatus(result.payment_status, language)})
              </p>
            </div>
          </div>

          {destinationText && (
            <div className="bg-[#F5F7FA] border border-zinc-200 p-4 text-xs space-y-1">
              <p className="text-zinc-600 flex items-center gap-1.5 font-semibold">
                <MapPin className="w-3.5 h-3.5 text-[#11245C]" />
                <span>{tr(language, 'Delivery Destination', 'ডেলিভারির ঠিকানা')}</span>
              </p>
              <p className="text-zinc-600 leading-relaxed">{destinationText}</p>
            </div>
          )}

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-zinc-900">{tr(language, 'Order Items', 'অর্ডারের পণ্যসমূহ')}</p>
            {result.items?.map((it: any) => (
              <div key={it.id} className="flex items-center justify-between gap-3 py-2 border-b border-zinc-200 text-zinc-700">
                <div className="flex items-center gap-3 min-w-0">
                  {it.product_image && (
                    <div className="w-10 h-10 bg-white border border-zinc-200 shrink-0 overflow-hidden">
                      <SmartImage src={it.product_image} alt={it.product_name} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 truncate">
                      {it.quantity} × {it.product_name}
                    </p>
                    {(it.color_name || it.size_label || it.model_name) && (
                      <p className="text-[11px] text-zinc-600">
                        {[it.color_name, it.size_label, it.model_name].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                <span className="font-mono tabular-nums text-zinc-900 shrink-0">{formatPrice(it.line_total)}</span>
              </div>
            ))}
            <div className="flex justify-between font-semibold text-sm pt-2 text-zinc-900">
              <span>{tr(language, 'Total', 'সর্বমোট')}</span>
              <span className="font-mono tabular-nums text-[#11245C]">{formatPrice(result.final_total)}</span>
            </div>
          </div>

          <div className="bg-[#F5F7FA] text-zinc-800 border border-[#11245C]/25 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-semibold text-[#11245C] tracking-wider">
                {tr(language, 'BUYER APP DOWNLOAD', 'অ্যাপ ডাউনলোড করুন')}
              </p>
              <p className="text-zinc-600 mt-0.5">
                <BrandWordmark
                  surface="light"
                  text={tr(
                    language,
                    'Install the SHOPNEXA MERIDIAN STORE Buyer App for products and live tracking.',
                    'পণ্য ব্রাউজ ও লাইভ অর্ডার ট্র্যাক করতে SHOPNEXA MERIDIAN STORE অ্যাপ ইনস্টল করুন।'
                  )}
                />
              </p>
            </div>
            <PWAInstallButton variant="banner" label={tr(language, 'Download App', 'অ্যাপ ডাউনলোড')} />
          </div>
        </div>
      )}
    </div>
  );
}

