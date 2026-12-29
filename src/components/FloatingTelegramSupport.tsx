import React, { useState, useEffect, useRef } from 'react';
import { Send, X, ExternalLink, MessageCircle, Trash2, ShieldCheck, Loader2 } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr, translateSiteDefault } from '../i18n.ts';
import { BrandWordmark } from './BrandWordmark.tsx';

interface SupportChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isError?: boolean;
  badge?: string;
}

const SUPPORT_CHAT_STORAGE_KEY = 'shopnexa_support_ai_chat_v1';
const SUPPORT_BTN_POS_KEY = 'shopnexa_support_btn_pos_v1';

function clampButtonPosition(right: number, bottom: number, width = 48, height = 48): { right: number; bottom: number } {
  if (typeof window === 'undefined') return { right: 14, bottom: 80 };
  const maxRight = Math.max(8, window.innerWidth - width - 8);
  const maxBottom = Math.max(8, window.innerHeight - height - 8);
  return {
    right: Math.round(Math.max(8, Math.min(maxRight, right))),
    bottom: Math.round(Math.max(8, Math.min(maxBottom, bottom))),
  };
}

function loadSavedButtonPosition(): { right: number; bottom: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SUPPORT_BTN_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { right?: number; bottom?: number };
    if (
      typeof parsed?.right === 'number' &&
      typeof parsed?.bottom === 'number' &&
      Number.isFinite(parsed.right) &&
      Number.isFinite(parsed.bottom)
    ) {
      return clampButtonPosition(parsed.right, parsed.bottom);
    }
    return null;
  } catch {
    return null;
  }
}

function loadSavedMessages(): SupportChatMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(SUPPORT_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string'
      )
      .slice(-20);
  } catch {
    return [];
  }
}

export function FloatingTelegramSupport() {
  const { settings, language, navigate } = useStore();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'ai' | 'telegram'>('ai');
  const [position, setPosition] = useState<{ right: number; bottom: number } | null>(() => loadSavedButtonPosition());
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    initRight: number;
    initBottom: number;
    width: number;
    height: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    initRight: 0,
    initBottom: 0,
    width: 48,
    height: 48,
    moved: false,
  });
  const suppressClickRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [messages, setMessages] = useState<SupportChatMessage[]>(() => loadSavedMessages());
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const supportUrl = settings?.telegram_support_url || 'https://t.me/ShoponexaMarketplaceSuport';
  const supportUser = settings?.telegram_support_username || '@ShoponexaMarketplaceSuport';
  const instructions = translateSiteDefault(
    settings?.telegram_support_instructions,
    'Message @ShoponexaMarketplaceSuport on Telegram with your Order ID or product question for priority assistance.',
    'অর্ডার আইডি বা পণ্য বিষয়ক যেকোনো প্রশ্নে দ্রুত সহায়তার জন্য টেলিগ্রামে @ShoponexaMarketplaceSuport-এ মেসেজ করুন।',
    language
  );

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SUPPORT_CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-20)));
    } catch {
      // ignore storage errors
    }
  }, [messages]);

  useEffect(() => {
    if (!open || activeTab !== 'ai') return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [open, activeTab, messages, sending]);

  useEffect(() => {
    if (open && activeTab === 'ai') {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open, activeTab]);

  const quickPrompts =
    language === 'bn'
      ? [
          'বিকাশ ও নগদ নম্বর কত?',
          'ডেলিভারি সময় ও চার্জ কত?',
          'অর্ডার ট্র্যাক করব কীভাবে?',
          'সারা বিশ্বে কীভাবে অর্ডার করব?',
        ]
      : [
          'What is the bKash / Nagad number?',
          'Delivery time & charge?',
          'How do I track my order?',
          'How do worldwide orders work?',
        ];

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    const userMsg: SupportChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };
    const nextHistory = [...messages.filter((m) => !m.isError), userMsg].slice(-8);
    setMessages((prev) => [...prev, userMsg]);
    if (!rawText) setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          language,
          history: nextHistory.slice(0, -1).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        source?: string;
        aiUsed?: boolean;
        noticeBn?: string;
        noticeEn?: string;
        error?: string;
        errorEn?: string;
      };
      if (!res.ok || !data.reply) {
        const errText =
          (language === 'bn' ? data.error : data.errorEn || data.error) ||
          tr(
            language,
            'Could not get a reply right now. Please try again or use Telegram Support.',
            'এই মুহূর্তে উত্তর পাওয়া যায়নি। আবার চেষ্টা করুন অথবা টেলিগ্রাম সাপোর্টে মেসেজ করুন।'
          );
        setMessages((prev) => [
          ...prev,
          { id: `e-${Date.now()}`, role: 'assistant', text: errText, isError: true },
        ]);
        return;
      }

      const badge =
        data.source === 'store-faq'
          ? language === 'bn'
            ? data.noticeBn || 'লাইভ স্টোর তথ্য'
            : data.noticeEn || 'Live Store Info'
          : data.source === 'gemini'
          ? 'Gemini AI'
          : undefined;

      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: data.reply || '', badge },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: tr(
            language,
            'Connection issue. Please check your internet or use Telegram Support.',
            'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। অনুগ্রহ করে আবার চেষ্টা করুন বা টেলিগ্রাম সাপোর্টে যোগাযোগ করুন।'
          ),
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => {
        if (!prev) return prev;
        const rect = buttonRef.current?.getBoundingClientRect();
        return clampButtonPosition(prev.right, prev.bottom, rect?.width || 48, rect?.height || 48);
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleButtonPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      initRight: window.innerWidth - rect.right,
      initBottom: window.innerHeight - rect.bottom,
      width: rect.width || 48,
      height: rect.height || 48,
      moved: false,
    };
    suppressClickRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture is unavailable
    }
    setDragging(true);
  };

  const handleButtonPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      setPosition(
        clampButtonPosition(
          dragRef.current.initRight - dx,
          dragRef.current.initBottom - dy,
          dragRef.current.width,
          dragRef.current.height
        )
      );
    }
  };

  const finishButtonDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current.pointerId !== e.pointerId) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.pointerId = null;
    dragRef.current.moved = false;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (wasMoved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 150);
      setPosition((current) => {
        if (current) {
          try {
            window.localStorage.setItem(SUPPORT_BTN_POS_KEY, JSON.stringify(current));
          } catch {
            // ignore storage errors
          }
        }
        return current;
      });
    }
  };

  return (
    <>
      {open && (
        <div className="fixed bottom-36 lg:bottom-20 right-3.5 lg:right-5 z-40">
        <div
          role="dialog"
          aria-label={tr(language, '24/7 Customer Support', '২৪/৭ কাস্টমার সাপোর্ট')}
          className="w-[calc(100vw-1.75rem)] max-w-[360px] bg-white text-zinc-900 border border-zinc-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[min(72vh,520px)] cursor-default"
        >
          {/* Header */}
          <div className="bg-[#11245C] text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="text-xs font-extrabold tracking-wide text-white truncate">
                <BrandWordmark surface="dark" text={tr(language, 'SHOPNEXA MERIDIAN STORE 24/7 Support', 'SHOPNEXA MERIDIAN STORE ২৪/৭ সাপোর্ট')} />
              </p>
              <p className="text-[11px] text-white/85 flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                <span>
                  {activeTab === 'ai'
                    ? tr(language, 'Instant Help • Always Online', 'তাৎক্ষণিক সাপোর্ট • সবসময় চালু')
                    : supportUser}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {activeTab === 'ai' && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  title={tr(language, 'Clear chat', 'চ্যাট মুছুন')}
                  aria-label={tr(language, 'Clear chat', 'চ্যাট মুছুন')}
                  className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={tr(language, 'Close support panel', 'সাপোর্ট বন্ধ করুন')}
                className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="grid grid-cols-2 border-b border-zinc-200 bg-[#F5F7FA] shrink-0 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className={`py-2.5 flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
                activeTab === 'ai'
                  ? 'border-[#11245C] text-[#11245C] bg-white'
                  : 'border-transparent text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{tr(language, '24/7 AI Chat', 'AI চ্যাট ২৪/৭')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('telegram')}
              className={`py-2.5 flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
                activeTab === 'telegram'
                  ? 'border-[#11245C] text-[#11245C] bg-white'
                  : 'border-transparent text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{tr(language, 'Telegram', 'টেলিগ্রাম')}</span>
            </button>
          </div>

          {activeTab === 'ai' ? (
            <>
              {/* Messages */}
              <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-white min-h-[200px]"
              >
                <div className="bg-[#F5F7FA] border border-zinc-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-zinc-800 leading-relaxed">
                  {tr(
                    language,
                    'Assalamu Alaikum! Ask me anything about products, bKash/Nagad Send Money, delivery time, or paste your Order ID (SN-...) to check status.',
                    'আসসালামু আলাইকুম! পণ্য, বিকাশ/নগদ সেন্ড মানি, ডেলিভারি সময় বা আপনার অর্ডার আইডি (SN-...) লিখে স্ট্যাটাস জানতে যেকোনো প্রশ্ন করুন।'
                  )}
                </div>

                {messages.length === 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="px-2.5 py-1.5 rounded-full border border-[#11245C]/25 bg-[#F5F7FA] hover:bg-[#11245C] hover:text-white text-[#11245C] text-[11px] font-medium transition-colors text-left"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                        m.role === 'user'
                          ? 'bg-[#11245C] text-white rounded-tr-sm'
                          : m.isError
                          ? 'bg-amber-50 border border-amber-200 text-amber-900 rounded-tl-sm'
                          : 'bg-[#F5F7FA] border border-zinc-200 text-zinc-800 rounded-tl-sm'
                      }`}
                    >
                      {m.text}
                      {m.badge && (
                        <p className="mt-1.5 pt-1 border-t border-zinc-200/80 text-[10px] text-zinc-500">
                          {m.badge}
                        </p>
                      )}
                      {m.isError && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('telegram')}
                          className="block mt-1.5 text-[11px] font-semibold underline text-[#11245C]"
                        >
                          {tr(language, 'Open Telegram Support →', 'টেলিগ্রাম সাপোর্টে যান →')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {sending && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 bg-[#F5F7FA] border border-zinc-200 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs text-zinc-600">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#11245C]" />
                      <span>{tr(language, 'Typing reply...', 'উত্তর লিখছে...')}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Input bar */}
              <div className="border-t border-zinc-200 bg-[#F5F7FA] p-2.5 space-y-1.5 shrink-0">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    maxLength={600}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={tr(language, 'Ask anything...', 'আপনার প্রশ্ন লিখুন...')}
                    className="flex-1 min-w-0 bg-white border border-zinc-300 rounded-xl px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    aria-label={tr(language, 'Send message', 'মেসেজ পাঠান')}
                    className="h-9 w-9 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
                <div className="flex items-center justify-between gap-2 px-1 text-[10px] text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-700 shrink-0" />
                    <span>{tr(language, 'Never share PIN or OTP', 'পিন বা ওটিপি শেয়ার করবেন না')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate({ page: 'track' });
                    }}
                    className="font-semibold text-[#11245C] hover:underline whitespace-nowrap"
                  >
                    {tr(language, 'Track Order', 'অর্ডার ট্র্যাক')}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="p-4 space-y-3 bg-white">
              <div>
                <p className="text-xs font-bold text-[#11245C]">
                  <BrandWordmark
                    surface="light"
                    text={tr(
                      language,
                      'Direct Human Support (Telegram)',
                      'সরাসরি কাস্টমার সাপোর্ট (টেলিগ্রাম)'
                    )}
                  />
                </p>
                <p className="text-xs font-mono text-zinc-600 mt-0.5">{supportUser}</p>
              </div>
              <p className="text-xs text-zinc-600 leading-relaxed">{instructions}</p>
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 rounded-xl bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{tr(language, 'Open Telegram Support', 'টেলিগ্রাম সাপোর্ট খুলুন')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
        </div>
      )}

      <div
        ref={containerRef}
        style={position ? { right: `${position.right}px`, bottom: `${position.bottom}px` } : undefined}
        className={
          position
            ? 'fixed z-40 select-none'
            : 'fixed bottom-20 lg:bottom-5 right-3.5 lg:right-5 z-40 select-none'
        }
      >
        <button
          ref={buttonRef}
          type="button"
          onPointerDown={handleButtonPointerDown}
          onPointerMove={handleButtonPointerMove}
          onPointerUp={finishButtonDrag}
          onPointerCancel={finishButtonDrag}
          onClick={(e) => {
            if (suppressClickRef.current) {
              e.preventDefault();
              suppressClickRef.current = false;
              return;
            }
            setOpen((v) => !v);
          }}
          style={{ touchAction: 'none' }}
          aria-label={tr(language, '24/7 AI & Telegram Support', '২৪/৭ AI ও টেলিগ্রাম সাপোর্ট')}
          className={`h-12 w-12 sm:w-auto sm:h-11 sm:px-4 rounded-full bg-[#11245C] hover:bg-[#0B1A44] text-white shadow-lg shadow-[#11245C]/30 flex items-center justify-center gap-2 text-xs font-semibold relative touch-none select-none cursor-grab active:cursor-grabbing ${dragging ? 'scale-105 shadow-xl' : 'transition-colors'}`}
        >
          {open ? (
            <X className="w-5 h-5 sm:w-4 sm:h-4 text-white pointer-events-none" />
          ) : (
            <MessageCircle className="w-5 h-5 sm:w-4 sm:h-4 text-white pointer-events-none" />
          )}
          <span className="hidden sm:inline pointer-events-none">
            {tr(language, '24/7 AI Support', 'AI সাপোর্ট ২৪/৭')}
          </span>
          {!open && (
            <span className="absolute -top-0.5 -right-0.5 sm:static w-2.5 h-2.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 ring-2 ring-white sm:ring-0 pointer-events-none" />
          )}
        </button>
      </div>
    </>
  );
}
