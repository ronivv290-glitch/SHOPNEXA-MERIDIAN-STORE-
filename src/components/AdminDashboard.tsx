import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  LayoutDashboard,
  Package,
  Link2,
  ShoppingCart,
  Users,
  Truck,
  CreditCard,
  Tag,
  MessageSquare,
  Settings,
  Download,
  Upload,
  LogOut,
  Plus,
  Trash2,
  Edit3,
  Printer,
  Send,
  Shield,
  ExternalLink,
  KeyRound,
  Eye,
  Globe,
  Search,
  Copy,
  HardDrive,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  Mail,
  Clock,
  Wand2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import type {
  Product,
  Order,
  Coupon,
  Review,
  ShippingZone,
  CourierService,
  PaymentSetting,
  SiteSettings,
} from '../types.ts';
import {
  tr,
  translateCategory,
  translateOrderStatus,
  translatePaymentStatus,
  translateApiMessage,
  translateCountry,
  translateDistrict,
  translatePaymentGatewayName,
  translateShippingZoneName,
  translateEstimatedDelivery,
  translateCourierName,
  translateProductVerifyLabel,
  getCurrencyLabel,
  formatDetailedAddress,
  type LanguageCode,
} from '../i18n.ts';
import { AdminProductEditor } from './AdminProductEditor.tsx';
import { AdminApprovalsTab, type PmConfig } from './AdminApprovalsTab.tsx';
import { AdminAiEditorPanel } from './AdminAiEditorPanel.tsx';
import type { ProductUploadSubmission } from './ProductUploadView.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { SmartImage } from './SmartImage.tsx';
import { BrandWordmark } from './BrandWordmark.tsx';
import { formatBytes } from '../utils/imageOptimizer.ts';
import { copyTextToClipboard, getProductDirectPath, getProductDirectUrl } from '../utils/productUrl.ts';
import { getLocalizedProductContent } from '../utils/productText.ts';

type AdminTab =
  | 'overview'
  | 'ai-editor'
  | 'approvals'
  | 'products'
  | 'categories'
  | 'affiliates'
  | 'orders'
  | 'customers'
  | 'shipping'
  | 'payments'
  | 'coupons'
  | 'reviews'
  | 'social'
  | 'settings';

const PENDING_ADMIN_FLOW_KEY = 'shopnexa_pending_admin_flow';

interface PendingAdminLoginFlow {
  loginStep: 2 | 3 | 4;
  stepToken: string;
  verifiedGmailForSession: string;
  step4Info: {
    verificationType?: 'gmail_otp' | 'secret_code';
    emailConfigured: boolean;
    emailSent: boolean;
    emailProvider: string;
    deliveryError?: string;
    hasRecoveryCodes: boolean;
    unusedRecoveryCodesCount: number;
    hasEnvRecoveryKey: boolean;
  } | null;
  recoveryMode: boolean;
  expiresAt: number;
}

function clearPendingAdminFlow(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_ADMIN_FLOW_KEY);
    window.localStorage.removeItem(PENDING_ADMIN_FLOW_KEY);
  } catch {
    // ignore storage failures
  }
}

function loadPendingAdminFlow(): PendingAdminLoginFlow | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.sessionStorage.getItem(PENDING_ADMIN_FLOW_KEY) ||
      window.localStorage.getItem(PENDING_ADMIN_FLOW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingAdminLoginFlow>;
    if (
      (parsed.loginStep !== 2 && parsed.loginStep !== 3 && parsed.loginStep !== 4) ||
      typeof parsed.stepToken !== 'string' ||
      !parsed.stepToken.trim() ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now()
    ) {
      clearPendingAdminFlow();
      return null;
    }
    return {
      loginStep: parsed.loginStep,
      stepToken: parsed.stepToken,
      verifiedGmailForSession: typeof parsed.verifiedGmailForSession === 'string' ? parsed.verifiedGmailForSession : '',
      step4Info: parsed.step4Info ?? null,
      recoveryMode: Boolean(parsed.recoveryMode),
      expiresAt: parsed.expiresAt,
    };
  } catch {
    clearPendingAdminFlow();
    return null;
  }
}

function savePendingAdminFlow(flow: PendingAdminLoginFlow): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(flow);
    window.sessionStorage.setItem(PENDING_ADMIN_FLOW_KEY, serialized);
    window.localStorage.setItem(PENDING_ADMIN_FLOW_KEY, serialized);
  } catch {
    // ignore storage failures
  }
}

export function AdminDashboard() {
  const {
    adminToken,
    adminSessionChecking,
    setAdminSession,
    logoutAdmin,
    categories,
    products: storeProducts,
    paymentSettings: storePaymentSettings,
    settings,
    formatPrice,
    refreshStore,
    showToast,
    language,
    setLanguage,
    navigate,
  } = useStore();

  const [authStatus, setAuthStatus] = useState<{
    envConfigured: boolean;
    needsInitialSetup: boolean;
    authSteps?: number;
    loginMode?: 'password_gmail' | 'brevo_otp' | 'secret_code';
    hasSecretCode?: boolean;
    emailConfigured?: boolean;
    emailProvider?: string;
    hasRecoveryCodes?: boolean;
  } | null>(null);
  const initialPendingFlowRef = useRef<PendingAdminLoginFlow | null | undefined>(undefined);
  if (initialPendingFlowRef.current === undefined) {
    initialPendingFlowRef.current = loadPendingAdminFlow();
  }
  const initialPendingFlow = initialPendingFlowRef.current;

  const [adminUsername, setAdminUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [gmailInput, setGmailInput] = useState('');
  const [verifiedGmailForSession, setVerifiedGmailForSession] = useState(
    () => initialPendingFlow?.verifiedGmailForSession || ''
  );
  const [otpInput, setOtpInput] = useState('');
  const [secretCodeInput, setSecretCodeInput] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [stepToken, setStepToken] = useState(() => initialPendingFlow?.stepToken || '');
  const [stepExpiresAt, setStepExpiresAt] = useState<number>(() => initialPendingFlow?.expiresAt || 0);
  const [stepRemainingSec, setStepRemainingSec] = useState<number>(() =>
    initialPendingFlow?.expiresAt ? Math.max(0, Math.floor((initialPendingFlow.expiresAt - Date.now()) / 1000)) : 0
  );
  const [loginStep, setLoginStep] = useState<1 | 2 | 3 | 4>(() => initialPendingFlow?.loginStep || 1);
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1);
  const [stepError, setStepError] = useState('');
  const [step4Info, setStep4Info] = useState<{
    verificationType?: 'gmail_otp' | 'secret_code';
    emailConfigured: boolean;
    emailSent: boolean;
    emailProvider: string;
    deliveryError?: string;
    hasRecoveryCodes: boolean;
    unusedRecoveryCodesCount: number;
    hasEnvRecoveryKey: boolean;
  } | null>(() => initialPendingFlow?.step4Info ?? null);
  const [recoveryMode, setRecoveryMode] = useState(() => Boolean(initialPendingFlow?.recoveryMode));
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [bootstrapConfirmPassword, setBootstrapConfirmPassword] = useState('');
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [securitySummary, setSecuritySummary] = useState<{
    emailConfig: {
      configured: boolean;
      provider: 'resend' | 'brevo' | 'smtp' | 'none';
      source: 'env' | 'db' | 'none';
      host: string;
      port: number;
      maskedUser: string;
      fromEmail: string;
    };
    loginMode?: 'password_gmail' | 'brevo_otp' | 'secret_code';
    authSteps?: number;
    hasSecretCode?: boolean;
    unusedRecoveryCodesCount: number;
    hasEnvRecoveryKey: boolean;
  } | null>(null);
  const [modeForm, setModeForm] = useState<{
    loginMode: 'password_gmail' | 'brevo_otp' | 'secret_code';
    secretCode: string;
    currentPasscode: string;
  }>({
    loginMode: 'brevo_otp',
    secretCode: '',
    currentPasscode: '',
  });
  const [modeSaving, setModeSaving] = useState(false);
  const [brevoForm, setBrevoForm] = useState({
    brevoApiKey: '',
    brevoFrom: '',
    currentPasscode: '',
  });
  const [brevoSaving, setBrevoSaving] = useState(false);
  const [testEmailAddress, setTestEmailAddress] = useState('');
  const [testEmailBusy, setTestEmailBusy] = useState(false);
  const [regenRecoveryPass, setRegenRecoveryPass] = useState('');
  const [regenRecoveryBusy, setRegenRecoveryBusy] = useState(false);

  const [adminDisplayName, setAdminDisplayName] = useState('');
  const [adminSessionRemainingSec, setAdminSessionRemainingSec] = useState<number>(0);
  const [trxCheckBusyId, setTrxCheckBusyId] = useState<number | null>(null);
  const [trxCheckResults, setTrxCheckResults] = useState<Record<number, { verdict: string; note: string }>>({});
  const [zipBusy, setZipBusy] = useState(false);
  const [githubZipBusy, setGithubZipBusy] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [credForm, setCredForm] = useState({ currentPasscode: '', newUsername: '', newPasscode: '', newGmail: '' });
  const [credBusy, setCredBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [showGithubModal, setShowGithubModal] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [daysFilter, setDaysFilter] = useState(30);
  const [analytics, setAnalytics] = useState<any>(null);
  const [storageStats, setStorageStats] = useState<{
    total_products: number;
    own_products: number;
    affiliate_products: number;
    active_products: number;
    draft_products: number;
    unlimited_products: boolean;
    unlimited_images?: boolean;
    no_expiration?: boolean;
    max_file_size_mb: number;
    media_files_count: number;
    media_bytes: number;
    db_bytes: number;
    used_bytes?: number;
    disk_free_bytes: number | null;
    disk_total_bytes: number | null;
    storage_persistent?: boolean;
    storage_mode?: 'persistent_disk' | 'ephemeral_render' | 'cloud_postgres';
    data_dir?: string;
    uploads_dir?: string;
    cloud_db?: {
      configured: boolean;
      connected: boolean;
      provider: string;
      restored_on_boot: boolean;
      last_sync_at: string | null;
      last_error: string | null;
    };
  } | null>(null);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [pmSubmissions, setPmSubmissions] = useState<ProductUploadSubmission[]>([]);
  const [pmConfig, setPmConfig] = useState<PmConfig | null>(null);
  const [prodSearch, setProdSearch] = useState('');
  const [prodTypeFilter, setProdTypeFilter] = useState<'all' | 'own' | 'affiliate'>('all');
  const [prodStatusFilter, setProdStatusFilter] = useState<'all' | 'active' | 'draft' | 'out_of_stock'>('all');
  const [prodCategoryFilter, setProdCategoryFilter] = useState<number | 'all'>('all');
  const [prodPage, setProdPage] = useState(1);
  const [prodPageSize, setProdPageSize] = useState<25 | 50 | 100>(25);
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [confirmBulkDeleteSelected, setConfirmBulkDeleteSelected] = useState(false);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);

  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [affiliateReports, setAffiliateReports] = useState<{ clicks: any[]; byProduct: any[] }>({
    clicks: [],
    byProduct: [],
  });
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [shippingData, setShippingData] = useState<{ zones: ShippingZone[]; couriers: CourierService[] }>({
    zones: [],
    couriers: [],
  });
  const [paymentData, setPaymentData] = useState<{ settings: PaymentSetting[]; records: any[] }>({
    settings: [],
    records: [],
  });
  const [quickEditPayGw, setQuickEditPayGw] = useState<'bkash' | 'nagad' | null>(null);
  const [quickEditPayNum, setQuickEditPayNum] = useState('');
  const [savingPayGw, setSavingPayGw] = useState<string | null>(null);
  const [savedPayGw, setSavedPayGw] = useState<string | null>(null);
  const [errorLogs, setErrorLogs] = useState<any[]>([]);
  const [blockedGmails, setBlockedGmails] = useState<any[]>([]);
  const [blockedNotice, setBlockedNotice] = useState('');
  const [apkUploading, setApkUploading] = useState(false);

  const [editingProduct, setEditingProduct] = useState<{
    open: boolean;
    product: Product | null;
    cloneFrom?: Product | null;
    defaultType: 'own' | 'affiliate';
  }>({
    open: false,
    product: null,
    cloneFrom: null,
    defaultType: 'own',
  });

  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    discount_type: 'percentage',
    discount_value: 10,
    min_order_value: 0,
    max_uses: 100,
    expires_at: '',
    campaign_name: '',
  });
  const [newZone, setNewZone] = useState({
    name: '',
    country: 'Bangladesh',
    district: '',
    area: '',
    base_fee: 2,
    free_shipping_threshold: 100,
    estimated_days: '2–4 Business Days',
  });
  const [newCourier, setNewCourier] = useState({
    name: '',
    contact_phone: '',
    tracking_url_template: '',
    supported_regions: 'Bangladesh',
    base_rate: 2,
  });
  const [siteForm, setSiteForm] = useState<SiteSettings | null>(settings);

  useEffect(() => {
    setSiteForm(settings);
  }, [settings]);

  useEffect(() => {
    fetch('/api/admin/auth/status', { cache: 'no-store' })
      .then((r) => r.json())
      .then((status) => {
        setAuthStatus(status);
        if (status?.loginMode === 'password_gmail') {
          setLoginStep((prev) => {
            if (prev === 4) {
              clearPendingAdminFlow();
              setStepToken('');
              setStepExpiresAt(0);
              setStep4Info(null);
              setRecoveryMode(false);
              return 1;
            }
            return prev;
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (adminToken || loginStep === 1 || !stepToken || stepExpiresAt <= Date.now()) {
      clearPendingAdminFlow();
      return;
    }
    savePendingAdminFlow({
      loginStep,
      stepToken,
      verifiedGmailForSession,
      step4Info,
      recoveryMode,
      expiresAt: stepExpiresAt,
    });
  }, [adminToken, loginStep, stepToken, verifiedGmailForSession, step4Info, recoveryMode, stepExpiresAt]);

  useEffect(() => {
    if (adminToken || loginStep === 1 || stepExpiresAt <= 0) {
      setStepRemainingSec(0);
      return;
    }
    const updateRemaining = () => {
      const rem = Math.max(0, Math.floor((stepExpiresAt - Date.now()) / 1000));
      setStepRemainingSec(rem);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [adminToken, loginStep, stepExpiresAt]);

  const loadAllAdminData = useCallback(async () => {
    if (!adminToken) return;
    const headers = {
      Authorization: `Bearer ${adminToken}`,
      'X-Requested-With': 'XMLHttpRequest',
    };
    const safeJson = <T,>(url: string, fallback: T): Promise<T> =>
      fetch(url, { headers, credentials: 'include' })
        .then((r) => (r.ok ? r.json() : fallback))
        .catch(() => fallback);

    const [an, pr, or, cu, af, cp, rv, sh, py, lg, bg, me, st, sec, pms, pmc] = await Promise.all([
      safeJson<any>(`/api/admin/analytics?days=${daysFilter}`, null),
      safeJson<Product[]>('/api/admin/products', []),
      safeJson<Order[]>('/api/admin/orders', []),
      safeJson<any[]>('/api/admin/customers', []),
      safeJson<{ clicks: any[]; byProduct: any[] }>('/api/admin/affiliate-reports', { clicks: [], byProduct: [] }),
      safeJson<Coupon[]>('/api/admin/coupons', []),
      safeJson<Review[]>('/api/admin/reviews', []),
      safeJson<{ zones: ShippingZone[]; couriers: CourierService[] }>('/api/admin/shipping', {
        zones: [],
        couriers: [],
      }),
      safeJson<{ settings: PaymentSetting[]; records: any[] }>('/api/admin/payments', {
        settings: [],
        records: [],
      }),
      safeJson<any[]>('/api/admin/error-logs', []),
      safeJson<any[]>('/api/admin/blocked-gmails', []),
      safeJson<any>('/api/admin/auth/me', null),
      safeJson<any>('/api/admin/storage-stats', null),
      safeJson<any>('/api/admin/auth/security-summary', null),
      safeJson<ProductUploadSubmission[]>('/api/admin/pm-submissions', []),
      safeJson<PmConfig | null>('/api/admin/pm-config', null),
    ]);
    if (an) setAnalytics(an);
    if (me?.username) setAdminDisplayName(me.username);
    if (st) setStorageStats(st);
    if (sec) {
      setSecuritySummary(sec);
      if (sec.loginMode) {
        setModeForm((prev) => ({ ...prev, loginMode: sec.loginMode }));
      }
    }
    setAdminProducts(pr);
    setPmSubmissions(Array.isArray(pms) ? pms : []);
    if (pmc) setPmConfig(pmc);
    setOrders(or);
    setCustomers(cu);
    setAffiliateReports(af);
    setCoupons(cp);
    setReviews(rv);
    setShippingData(sh);
    setPaymentData(py);
    setErrorLogs(lg);
    setBlockedGmails(bg);
  }, [adminToken, daysFilter]);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  useEffect(() => {
    if (storeProducts.length === 0) return;
    const byId = new Map(storeProducts.map((p) => [p.id, p]));
    setAdminProducts((prev) =>
      prev.map((ap) => {
        const sp = byId.get(ap.id);
        if (!sp) return ap;
        return {
          ...ap,
          bn_translation: sp.bn_translation || ap.bn_translation,
          translations: { ...(ap.translations || {}), ...(sp.translations || {}) },
        };
      })
    );
  }, [storeProducts]);

  useEffect(() => {
    setProdPage(1);
  }, [prodSearch, prodTypeFilter, prodStatusFilter, prodCategoryFilter, prodPageSize]);

  useEffect(() => {
    const idSet = new Set(adminProducts.map((p) => p.id));
    setSelectedProductIds((prev) => prev.filter((id) => idSet.has(id)));
  }, [adminProducts]);

  const resetLoginFlow = (keepBlocked = false) => {
    clearPendingAdminFlow();
    setLoginStep(1);
    setStepToken('');
    setStepExpiresAt(0);
    setStepRemainingSec(0);
    setPasscode('');
    setGmailInput('');
    setVerifiedGmailForSession('');
    setOtpInput('');
    setSecretCodeInput('');
    setResendCooldown(0);
    setStep4Info(null);
    setRecoveryMode(false);
    setRecoveryCodeInput('');
    setBootstrapConfirmPassword('');
    setStepError('');
    if (!keepBlocked) setBlockedNotice('');
  };

  const completeAdminLogin = (data: {
    token: string;
    username?: string;
    recoveryCodes?: string[];
  }) => {
    clearPendingAdminFlow();
    setBlockedNotice('');
    setStepError('');
    if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length > 0) {
      setFreshRecoveryCodes(data.recoveryCodes);
    }
    if (data.username) setAdminDisplayName(data.username);
    setAdminSession(data.token);
    resetLoginFlow();
    showToast(
      tr(
        language,
        'Admin login successful (5-hour session active)',
        'অ্যাডমিন লগইন সফল হয়েছে (৫ ঘণ্টার সেশন চালু হয়েছে)'
      ),
      'success'
    );
  };

  useEffect(() => {
    if (!adminToken) {
      setAdminSessionRemainingSec(0);
      return;
    }
    let expMs = 0;
    try {
      const parts = adminToken.split('.');
      if (parts.length >= 2) {
        const b64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        const parsed = JSON.parse(atob(padded)) as { exp?: number };
        if (typeof parsed?.exp === 'number' && parsed.exp > 0) {
          expMs = parsed.exp * 1000;
        }
      }
    } catch {
      expMs = 0;
    }
    if (!expMs) {
      expMs = Date.now() + 5 * 60 * 60 * 1000;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
      setAdminSessionRemainingSec(rem);
      if (rem <= 0) {
        logoutAdmin();
        showToast(
          tr(
            language,
            'Your 5-hour admin session has ended. Please sign in again.',
            '৫ ঘণ্টার অ্যাডমিন সেশন শেষ হয়েছে। দয়া করে আবার লগইন করুন।'
          ),
          'info'
        );
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [adminToken, logoutAdmin, showToast, language]);

  const formatSessionTimer = (totalSec: number) => {
    const safe = Math.max(0, Math.floor(totalSec));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setStepError('');
    try {
      if (authStatus?.needsInitialSetup) {
        if (setupStep === 1) {
          if (adminUsername.trim().length < 2) {
            setStepError(
              tr(
                language,
                'Please enter an administrator username (at least 2 characters).',
                'কমপক্ষে ২ অক্ষরের একটি অ্যাডমিন ইউজারনেম লিখুন।'
              )
            );
            return;
          }
          setStepError('');
          setSetupStep(2);
          return;
        }
        if (setupStep === 2) {
          if (passcode.length < 6) {
            setStepError(
              tr(
                language,
                'Please create a password with at least 6 characters.',
                'কমপক্ষে ৬ অক্ষরের একটি পাসওয়ার্ড লিখুন।'
              )
            );
            return;
          }
          setStepError('');
          setSetupStep(3);
          return;
        }
        const cleanedGmail = gmailInput.trim();
        if (!cleanedGmail.includes('@') || !cleanedGmail.includes('.')) {
          setStepError(
            tr(
              language,
              'Please enter a valid Gmail address.',
              'একটি সঠিক জিমেইল ঠিকানা লিখুন।'
            )
          );
          return;
        }
        const res = await fetch('/api/admin/auth/setup', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: adminUsername.trim(), passcode, gmail: cleanedGmail }),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg =
            translateApiMessage(data.error, language) ||
            tr(language, 'Administrator setup failed', 'অ্যাডমিন সেটআপ ব্যর্থ হয়েছে');
          setStepError(msg);
          showToast(msg, 'error');
          return;
        }
        setSetupStep(1);
        completeAdminLogin(data);
        return;
      }

      if (loginStep === 1) {
        setBlockedNotice('');
        const res = await fetch('/api/admin/auth/step1-username', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: adminUsername.trim() }),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg =
            translateApiMessage(data.error, language) ||
            tr(language, 'Incorrect administrator username.', 'ভুল অ্যাডমিন ইউজারনেম দেওয়া হয়েছে।');
          setStepError(msg);
          showToast(msg, 'error');
          return;
        }
        setStepToken(data.stepToken);
        setStepExpiresAt(typeof data.stepExpiresAt === 'number' ? data.stepExpiresAt : Date.now() + 30 * 60 * 1000);
        setPasscode('');
        setLoginStep(2);
        return;
      }

      if (loginStep === 2) {
        const res = await fetch('/api/admin/auth/step2-password', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stepToken, password: passcode }),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg =
            translateApiMessage(data.error, language) ||
            tr(language, 'Incorrect administrator password.', 'ভুল অ্যাডমিন পাসওয়ার্ড দেওয়া হয়েছে।');
          setStepError(msg);
          showToast(msg, 'error');
          if (data.restart) {
            resetLoginFlow();
            setStepError(msg);
          }
          return;
        }
        setStepToken(data.stepToken);
        setStepExpiresAt(typeof data.stepExpiresAt === 'number' ? data.stepExpiresAt : Date.now() + 30 * 60 * 1000);
        setPasscode('');
        setGmailInput('');
        setLoginStep(3);
        return;
      }

      if (loginStep === 3) {
        const submittedGmail = gmailInput.trim();
        const res = await fetch('/api/admin/auth/step3-gmail', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stepToken, gmail: submittedGmail }),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg =
            translateApiMessage(data.error, language) ||
            tr(language, 'Registered Gmail verification failed.', 'নিবন্ধিত জিমেইল মেলেনি।');
          showToast(msg, 'error');
          if (data.blocked || data.restart || res.status === 403 || res.status === 401) {
            resetLoginFlow(true);
            setBlockedNotice(msg);
          } else {
            setStepError(msg);
          }
          return;
        }
        if (data.completed && data.token) {
          completeAdminLogin(data);
          return;
        }
        setStepToken(data.stepToken);
        setStepExpiresAt(typeof data.stepExpiresAt === 'number' ? data.stepExpiresAt : Date.now() + 30 * 60 * 1000);
        setVerifiedGmailForSession(submittedGmail);
        setGmailInput('');
        setOtpInput('');
        setSecretCodeInput('');
        const emailSent = Boolean(data.emailSent);
        const emailConfigured = Boolean(data.emailConfigured);
        const verificationType: 'gmail_otp' | 'secret_code' =
          data.verificationType === 'secret_code' ? 'secret_code' : 'gmail_otp';
        setStep4Info({
          verificationType,
          emailConfigured,
          emailSent,
          emailProvider: data.emailProvider || 'none',
          deliveryError: data.deliveryError,
          hasRecoveryCodes: Boolean(data.hasRecoveryCodes),
          unusedRecoveryCodesCount: Number(data.unusedRecoveryCodesCount || 0),
          hasEnvRecoveryKey: Boolean(data.hasEnvRecoveryKey),
        });
        if (verificationType === 'secret_code') {
          setRecoveryMode(false);
        } else if (emailSent) {
          setResendCooldown(30);
          setRecoveryMode(false);
        } else {
          setRecoveryMode(!emailConfigured);
        }
        setLoginStep(4);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStep4SecretCodeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepToken || authBusy) return;
    setAuthBusy(true);
    setStepError('');
    try {
      const res = await fetch('/api/admin/auth/step4-secret-code/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepToken, secretCode: secretCodeInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          translateApiMessage(data.error, language) ||
          tr(language, 'Incorrect security passcode.', 'সিক্রেট পাসকোডটি সঠিক নয়।');
        setStepError(msg);
        showToast(msg, 'error');
        if (data.restart) {
          resetLoginFlow();
          setStepError(msg);
        }
        return;
      }
      completeAdminLogin(data);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStep4OtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepToken || authBusy) return;
    setAuthBusy(true);
    setStepError('');
    try {
      const res = await fetch('/api/admin/auth/step4-gmail-otp/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepToken, otp: otpInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          translateApiMessage(data.error, language) ||
          tr(language, 'Incorrect Gmail verification code.', 'জিমেইল ভেরিফিকেশন কোডটি সঠিক নয়।');
        setStepError(msg);
        showToast(msg, 'error');
        if (data.restart) {
          resetLoginFlow();
          setStepError(msg);
        }
        return;
      }
      completeAdminLogin(data);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStep4ResendOtp = async () => {
    if (!stepToken || !verifiedGmailForSession || authBusy || resendCooldown > 0) return;
    setAuthBusy(true);
    setStepError('');
    try {
      const res = await fetch('/api/admin/auth/step4-gmail-otp/resend', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepToken, gmail: verifiedGmailForSession }),
      });
      const data = await res.json();
      if (data.stepToken) {
        setStepToken(data.stepToken);
        setStepExpiresAt(typeof data.stepExpiresAt === 'number' ? data.stepExpiresAt : Date.now() + 30 * 60 * 1000);
      }
      if (!res.ok) {
        const msg =
          translateApiMessage(data.error, language) ||
          tr(language, 'Could not resend verification code.', 'কোড পুনরায় পাঠানো যায়নি।');
        setStepError(msg);
        showToast(msg, 'error');
        if (data.restart) {
          resetLoginFlow();
          setStepError(msg);
        }
        return;
      }
      setResendCooldown(30);
      setStep4Info((prev) => (prev ? { ...prev, emailSent: true, deliveryError: undefined } : prev));
      showToast(tr(language, 'A new 6-digit code was sent to your Gmail (valid 30 min)', 'আপনার জিমেইলে নতুন ৬-ডিজিট কোড পাঠানো হয়েছে (৩০ মিনিট কার্যকর)'), 'success');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStep4RecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepToken || authBusy) return;
    setAuthBusy(true);
    setStepError('');
    try {
      const res = await fetch('/api/admin/auth/step4-recovery', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepToken, recoveryCode: recoveryCodeInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          translateApiMessage(data.error, language) ||
          tr(language, 'Invalid or used recovery code.', 'রিকভারি কোডটি সঠিক নয় বা ব্যবহৃত হয়েছে।');
        setStepError(msg);
        showToast(msg, 'error');
        if (data.restart) {
          resetLoginFlow();
          setStepError(msg);
        }
        return;
      }
      completeAdminLogin(data);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStep4BootstrapRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepToken || authBusy) return;
    setAuthBusy(true);
    setStepError('');
    try {
      const res = await fetch('/api/admin/auth/step4-bootstrap-recovery', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepToken, password: bootstrapConfirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          translateApiMessage(data.error, language) ||
          tr(language, 'Recovery initialization failed.', 'রিকভারি সেটআপ ব্যর্থ হয়েছে।');
        setStepError(msg);
        showToast(msg, 'error');
        if (data.restart) {
          resetLoginFlow();
          setStepError(msg);
        }
        return;
      }
      completeAdminLogin(data);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveVerificationMode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || modeSaving) return;
    setModeSaving(true);
    try {
      const res = await fetch('/api/admin/auth/verification-mode', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          loginMode: modeForm.loginMode,
          secretCode: modeForm.secretCode.trim(),
          currentPasscode: modeForm.currentPasscode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          translateApiMessage(data.error, language) ||
            tr(language, 'Failed to update login mode', 'লগইন পদ্ধতি পরিবর্তন ব্যর্থ হয়েছে'),
          'error'
        );
        return;
      }
      setModeForm((prev) => ({ ...prev, secretCode: '', currentPasscode: '' }));
      setAuthStatus((prev) =>
        prev
          ? {
              ...prev,
              loginMode: data.loginMode,
              authSteps: data.authSteps,
              hasSecretCode: data.hasSecretCode,
            }
          : prev
      );
      showToast(tr(language, 'Admin login verification mode updated', 'অ্যাডমিন লগইন পদ্ধতি সফলভাবে আপডেট হয়েছে'), 'success');
      await loadAllAdminData();
    } finally {
      setModeSaving(false);
    }
  };

  const handleSaveBrevoConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || brevoSaving) return;
    setBrevoSaving(true);
    try {
      const res = await fetch('/api/admin/auth/brevo-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          brevoApiKey: brevoForm.brevoApiKey.trim(),
          brevoFrom: brevoForm.brevoFrom.trim(),
          currentPasscode: brevoForm.currentPasscode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          translateApiMessage(data.error, language) ||
            tr(language, 'Failed to save Brevo settings', 'ব্রেভো সেটিংস সংরক্ষণ ব্যর্থ হয়েছে'),
          'error'
        );
        return;
      }
      setBrevoForm((prev) => ({ ...prev, brevoApiKey: '', currentPasscode: '' }));
      showToast(tr(language, 'Brevo OTP service saved securely', 'ব্রেভো ওটিপি সার্ভিস সফলভাবে সংরক্ষণ হয়েছে'), 'success');
      await loadAllAdminData();
    } finally {
      setBrevoSaving(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || testEmailBusy || !testEmailAddress.trim()) return;
    setTestEmailBusy(true);
    try {
      const res = await fetch('/api/admin/auth/email-config/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ testEmail: testEmailAddress.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          translateApiMessage(data.error, language) ||
            tr(language, 'Test email failed', 'টেস্ট ইমেইল পাঠানো যায়নি'),
          'error'
        );
        return;
      }
      showToast(tr(language, 'Test verification email sent! Check your Gmail inbox.', 'টেস্ট ইমেইল পাঠানো হয়েছে! আপনার জিমেইল ইনবক্স দেখুন।'), 'success');
    } finally {
      setTestEmailBusy(false);
    }
  };

  const handleRegenerateRecoveryCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || regenRecoveryBusy) return;
    setRegenRecoveryBusy(true);
    try {
      const res = await fetch('/api/admin/auth/recovery-codes/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ currentPasscode: regenRecoveryPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          translateApiMessage(data.error, language) ||
            tr(language, 'Could not regenerate recovery codes', 'রিকভারি কোড তৈরি করা যায়নি'),
          'error'
        );
        return;
      }
      setRegenRecoveryPass('');
      setFreshRecoveryCodes(data.recoveryCodes);
      showToast(tr(language, 'New one-time recovery codes generated', 'নতুন রিকভারি কোড তৈরি হয়েছে'), 'success');
      await loadAllAdminData();
    } finally {
      setRegenRecoveryBusy(false);
    }
  };

  if (!adminToken && adminSessionChecking) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-14 bg-[#F5F7FA]">
        <div className="flex items-center gap-3 border border-[#11245C]/20 bg-white px-5 py-4 text-sm font-semibold text-[#11245C] shadow-sm">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>{tr(language, 'Checking active admin session...', 'চলমান অ্যাডমিন সেশন যাচাই হচ্ছে...')}</span>
        </div>
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-3 sm:px-4 py-8 sm:py-14 bg-[#F5F7FA]">
        <div className="w-full max-w-md border border-[#11245C]/25 bg-white text-zinc-800 p-5 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 text-[#11245C]">
              {(authStatus?.needsInitialSetup ? setupStep : loginStep) === 4 ? (
                <ShieldCheck className="w-7 h-7 shrink-0" />
              ) : (authStatus?.needsInitialSetup ? setupStep : loginStep) === 3 ? (
                <Mail className="w-6 h-6 shrink-0" />
              ) : (authStatus?.needsInitialSetup ? setupStep : loginStep) === 2 ? (
                <KeyRound className="w-6 h-6 shrink-0" />
              ) : (
                <Shield className="w-6 h-6 shrink-0" />
              )}
              <div>
                <p className="text-[11px] font-semibold tracking-[0.2em] text-[#11245C]">
                  <BrandWordmark text={tr(language, 'SHOPNEXA MERIDIAN STORE CONSOLE', 'SHOPNEXA MERIDIAN STORE অ্যাডমিন প্যানেল')} />
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-900">
                  {authStatus?.needsInitialSetup
                    ? setupStep === 1
                      ? tr(language, 'Admin Setup', 'অ্যাডমিন সেটআপ')
                      : setupStep === 2
                      ? tr(language, 'Set Admin Password', 'পাসওয়ার্ড সেট করুন')
                      : tr(language, 'Register Gmail', 'জিমেইল যুক্ত করুন')
                    : loginStep === 1
                    ? tr(language, 'Admin Sign In', 'অ্যাডমিন সাইন ইন')
                    : loginStep === 2
                    ? tr(language, 'Verify Identity', 'পরিচয় যাচাই')
                    : loginStep === 3
                    ? tr(language, 'Account Verification', 'অ্যাকাউন্ট যাচাই')
                    : tr(language, 'Security Check', 'নিরাপত্তা যাচাই')}
                </h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
              className="px-2.5 py-1 border border-zinc-300 hover:border-[#11245C] text-xs font-semibold text-[#11245C] flex items-center gap-1 shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{language === 'en' ? 'বাংলা' : 'ইংরেজি'}</span>
            </button>
          </div>

          <p className="text-xs text-zinc-500 leading-relaxed">
            {authStatus?.needsInitialSetup
              ? setupStep === 1
                ? tr(
                    language,
                    'Enter your administrator username to continue.',
                    'এগিয়ে যেতে আপনার অ্যাডমিন ইউজারনেম লিখুন।'
                  )
                : setupStep === 2
                ? tr(
                    language,
                    'Create a password (at least 6 characters) to continue.',
                    'এগিয়ে যেতে কমপক্ষে ৬ অক্ষরের একটি পাসওয়ার্ড তৈরি করুন।'
                  )
                : tr(
                    language,
                    'Enter your Gmail address to complete setup.',
                    'সেটআপ সম্পন্ন করতে আপনার জিমেইল ঠিকানা লিখুন।'
                  )
              : loginStep === 1
              ? tr(
                  language,
                  'Enter your administrator username to continue.',
                  'এগিয়ে যেতে আপনার অ্যাডমিন ইউজারনেম লিখুন।'
                )
              : loginStep === 2
              ? tr(
                  language,
                  'Enter your administrator password to continue.',
                  'এগিয়ে যেতে আপনার অ্যাডমিন পাসওয়ার্ড লিখুন।'
                )
              : loginStep === 3
              ? tr(
                  language,
                  'Enter your registered Gmail address to continue.',
                  'এগিয়ে যেতে আপনার নিবন্ধিত জিমেইল ঠিকানা লিখুন।'
                )
              : step4Info?.verificationType === 'secret_code'
              ? tr(
                  language,
                  'Enter your private security passcode to unlock the dashboard.',
                  'ড্যাশবোর্ড খুলতে আপনার গোপন সিক্রেট পাসকোডটি লিখুন।'
                )
              : tr(
                  language,
                  'Enter the 6-digit verification code sent to your Gmail inbox.',
                  'আপনার জিমেইল ইনবক্সে পাঠানো ৬-ডিজিট ভেরিফিকেশন কোডটি লিখুন।'
                )}
          </p>

          {blockedNotice && (
            <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 leading-relaxed">
              {blockedNotice}
            </div>
          )}

          {stepError && (
            <div className="border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 leading-relaxed flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{stepError}</span>
            </div>
          )}

          {authStatus?.needsInitialSetup ? (
            <form onSubmit={handleAdminAuth} className="space-y-4 text-xs" autoComplete="off">
              {setupStep === 1 && (
                <div key="setup-step-1">
                  <label className="block text-zinc-600 font-medium mb-1">
                    {tr(language, 'Admin Username', 'অ্যাডমিন ইউজারনেম')}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder={tr(language, 'Enter admin username', 'অ্যাডমিন ইউজারনেম লিখুন')}
                    className="w-full bg-[#F5F7FA] border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 text-sm focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              )}

              {setupStep === 2 && (
                <div key="setup-step-2">
                  <label className="block text-zinc-600 font-medium mb-1">
                    {tr(language, 'Admin Password (min 6 chars)', 'অ্যাডমিন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)')}
                  </label>
                  <input
                    type="password"
                    required
                    autoFocus
                    minLength={6}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={tr(language, 'Create strong password', 'শক্তিশালী পাসওয়ার্ড লিখুন')}
                    className="w-full bg-[#F5F7FA] border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 text-sm focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              )}

              {setupStep === 3 && (
                <div key="setup-step-3">
                  <label className="block text-zinc-600 font-medium mb-1">
                    {tr(language, 'Registered Gmail Address', 'নিবন্ধিত জিমেইল ঠিকানা')}
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    value={gmailInput}
                    onChange={(e) => setGmailInput(e.target.value)}
                    placeholder={tr(language, 'Enter registered admin Gmail', 'নিবন্ধিত অ্যাডমিন জিমেইল লিখুন')}
                    className="w-full bg-[#F5F7FA] border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 text-sm focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-60 text-white font-semibold transition-colors"
              >
                {setupStep < 3
                  ? tr(language, 'Continue →', 'এগিয়ে যান →')
                  : authBusy
                  ? tr(language, 'Securing Account...', 'অ্যাকাউন্ট সংরক্ষণ হচ্ছে...')
                  : tr(language, 'Complete Setup & Enter Dashboard', 'সেটআপ সম্পন্ন করে ড্যাশবোর্ডে যান')}
              </button>

              {setupStep > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setStepError('');
                    setSetupStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : 1));
                  }}
                  className="w-full py-2.5 border border-zinc-300 hover:border-zinc-400 text-zinc-600 font-medium transition-colors"
                >
                  {tr(language, '← Back', '← পিছনে যান')}
                </button>
              )}
            </form>
          ) : loginStep < 4 ? (
            <form onSubmit={handleAdminAuth} className="space-y-4 text-xs" autoComplete="off">
              {loginStep === 1 && (
                <div>
                  <label className="block text-zinc-600 font-medium mb-1">
                    {tr(language, 'Admin Username', 'অ্যাডমিন ইউজারনেম')}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder={tr(language, 'Enter registered admin username', 'নিবন্ধিত অ্যাডমিন ইউজারনেম লিখুন')}
                    className="w-full bg-[#F5F7FA] border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 text-sm focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              )}

              {loginStep === 2 && (
                <div>
                  <label className="block text-zinc-600 font-medium mb-1">
                    {tr(language, 'Admin Password', 'অ্যাডমিন পাসওয়ার্ড')}
                  </label>
                  <input
                    type="password"
                    required
                    autoFocus
                    minLength={6}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={tr(language, 'Enter your password', 'আপনার পাসওয়ার্ড লিখুন')}
                    className="w-full bg-[#F5F7FA] border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 text-sm focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              )}

              {loginStep === 3 && (
                <div>
                  <label className="block text-zinc-600 font-medium mb-1">
                    {tr(language, 'Registered Gmail Address', 'নিবন্ধিত জিমেইল ঠিকানা')}
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    value={gmailInput}
                    onChange={(e) => setGmailInput(e.target.value)}
                    placeholder={tr(language, 'Enter registered admin Gmail', 'নিবন্ধিত অ্যাডমিন জিমেইল লিখুন')}
                    className="w-full bg-[#F5F7FA] border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 text-sm focus:border-[#11245C] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-60 text-white font-semibold transition-colors"
              >
                {authBusy
                  ? tr(language, 'Verifying...', 'যাচাই করা হচ্ছে...')
                  : tr(language, 'Continue →', 'এগিয়ে যান →')}
              </button>

              {loginStep > 1 && (
                <button
                  type="button"
                  onClick={() => resetLoginFlow()}
                  className="w-full py-2.5 border border-zinc-300 hover:border-zinc-400 text-zinc-600 font-medium transition-colors"
                >
                  {tr(language, 'Start Over', 'আবার শুরু করুন')}
                </button>
              )}
            </form>
          ) : (
            <div className="space-y-4 text-xs">
              {!recoveryMode ? (
                step4Info?.verificationType === 'secret_code' ? (
                  <div className="border border-[#11245C]/25 bg-[#F5F7FA] p-5 space-y-4 text-center">
                    <div className="w-16 h-16 mx-auto rounded-full bg-[#11245C]/10 border border-[#11245C]/30 flex items-center justify-center text-[#11245C]">
                      <KeyRound className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-zinc-900">
                        {tr(language, 'Enter Security Passcode', 'সিক্রেট পাসকোড দিন')}
                      </h2>
                      <p className="text-[11px] text-zinc-500 leading-relaxed">
                        {tr(
                          language,
                          'Enter your private security passcode to unlock the Admin Dashboard.',
                          'অ্যাডমিন ড্যাশবোর্ড আনলক করতে আপনার নির্ধারিত সিক্রেট পাসকোডটি লিখুন।'
                        )}
                      </p>
                    </div>
                    <form onSubmit={handleStep4SecretCodeVerify} className="space-y-3 text-left">
                      <input
                        type="password"
                        required
                        autoFocus
                        minLength={4}
                        value={secretCodeInput}
                        onChange={(e) => setSecretCodeInput(e.target.value)}
                        placeholder={tr(language, 'Enter Secret Passcode', 'সিক্রেট পাসকোড লিখুন')}
                        className="w-full bg-white border border-zinc-300 px-4 py-3 text-center text-base font-mono text-[#11245C] placeholder:text-zinc-400 placeholder:text-xs focus:border-[#11245C] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authBusy || secretCodeInput.trim().length < 4}
                        className="w-full py-3.5 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {authBusy
                            ? tr(language, 'Verifying...', 'যাচাই হচ্ছে...')
                            : tr(language, 'Unlock Admin Dashboard', 'অ্যাডমিন ড্যাশবোর্ড খুলুন')}
                        </span>
                      </button>
                    </form>
                    <button
                      type="button"
                      onClick={() => {
                        setStepError('');
                        setRecoveryMode(true);
                      }}
                      className="w-full py-2 border border-zinc-200 hover:border-[#11245C] text-zinc-500 hover:text-[#0B1A44] font-medium transition-colors"
                    >
                      {tr(language, 'Use Backup Recovery Code', 'বিকল্প রিকভারি কোড ব্যবহার করুন')}
                    </button>
                  </div>
                ) : (
                  <div className="border border-[#11245C]/25 bg-[#F5F7FA] p-5 space-y-4 text-center">
                    <div className="w-16 h-16 mx-auto rounded-full bg-[#11245C]/10 border border-[#11245C]/30 flex items-center justify-center text-[#11245C]">
                      <Mail className="w-8 h-8" />
                    </div>

                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-zinc-900">
                        {tr(language, 'Enter 6-Digit Gmail Verification Code', '৬-ডিজিট জিমেইল ভেরিফিকেশন কোড দিন')}
                      </h2>
                      <p className="text-[11px] text-zinc-500 leading-relaxed">
                        {step4Info?.emailSent
                          ? tr(
                              language,
                              'We sent a 6-digit verification code to your registered Gmail inbox. Valid for 30 minutes — this page stays saved while you switch to Gmail.',
                              'আপনার নিবন্ধিত জিমেইল ইনবক্সে ৬-ডিজিটের একটি ভেরিফিকেশন কোড পাঠানো হয়েছে। কোডটি ৩০ মিনিট কার্যকর থাকবে — জিমেইল থেকে কোড কপি করে আনতে গেলেও এই ধাপ হারাবে না।'
                            )
                          : step4Info?.emailConfigured
                          ? tr(
                              language,
                              `Email delivery reported an error (${step4Info.deliveryError || 'Mail error'}). Click Resend or use a recovery code below.`,
                              `ইমেইল পাঠাতে সমস্যা হয়েছে (${step4Info.deliveryError || 'সার্ভার ত্রুটি'})। আবার পাঠাতে ক্লিক করুন অথবা রিকভারি কোড ব্যবহার করুন।`
                            )
                          : tr(
                              language,
                              'Brevo API Key is not configured yet. Use a Backup Recovery Code below to enter Settings and add your Brevo API Key.',
                              'ব্রেভো এপিআই কী এখনো সেট করা হয়নি। নিচের বিকল্প রিকভারি কোড দিয়ে প্রবেশ করে সেটিংস থেকে ব্রেভো এপিআই কী সেট করুন।'
                            )}
                      </p>
                      {stepRemainingSec > 0 && (
                        <p className="text-[11px] font-mono text-[#11245C]">
                          {tr(
                            language,
                            `Code valid for ${Math.floor(stepRemainingSec / 60)}m ${String(stepRemainingSec % 60).padStart(2, '0')}s • 5-hour session after login`,
                            `সময় বাকি: ${Math.floor(stepRemainingSec / 60)} মি. ${String(stepRemainingSec % 60).padStart(2, '0')} সে. • লগইনের পর ৫ ঘণ্টা চালু থাকবে`
                          )}
                        </p>
                      )}
                    </div>

                    <form onSubmit={handleStep4OtpVerify} className="space-y-3 text-left">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        autoFocus
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                        placeholder={tr(language, 'Enter the 6-digit code sent to Gmail', 'জিমেইলে আসা ৬-ডিজিট কোডটি লিখুন')}
                        className="w-full bg-white border border-zinc-300 px-4 py-3 text-center text-lg font-mono tracking-[0.35em] text-[#11245C] placeholder:text-zinc-400 placeholder:text-xs placeholder:tracking-normal focus:border-[#11245C] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authBusy || otpInput.length !== 6}
                        className="w-full py-3.5 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {authBusy
                            ? tr(language, 'Verifying Code...', 'কোড যাচাই হচ্ছে...')
                            : tr(language, 'Verify Gmail Code & Enter Dashboard', 'জিমেইল কোড যাচাই করে প্রবেশ করুন')}
                        </span>
                      </button>
                    </form>

                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={authBusy || resendCooldown > 0 || !verifiedGmailForSession}
                        onClick={() => void handleStep4ResendOtp()}
                        className="w-full py-2 border border-zinc-300 hover:border-[#11245C] disabled:opacity-50 text-zinc-700 font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>
                          {resendCooldown > 0
                            ? tr(language, `Resend Code in ${resendCooldown}s`, `পুনরায় কোড পাঠান (${resendCooldown} সে.)`)
                            : tr(language, 'Resend Verification Code to Gmail', 'জিমেইলে আবার ভেরিফিকেশন কোড পাঠান')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setStepError('');
                          setRecoveryMode(true);
                        }}
                        className="w-full py-2 border border-zinc-200 hover:border-[#11245C] text-zinc-500 hover:text-[#0B1A44] font-medium transition-colors"
                      >
                        {tr(
                          language,
                          'Didn’t receive Gmail code? Use Backup Recovery Code',
                          'জিমেইল কোড না পেলে বিকল্প রিকভারি কোড ব্যবহার করুন'
                        )}
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <div className="border border-zinc-300 bg-[#F5F7FA] p-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#11245C]">
                      {tr(language, 'Secure Backup Recovery Verification', 'নিরাপদ বিকল্প রিকভারি পদ্ধতি')}
                    </h2>
                    <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                      {!step4Info?.emailConfigured && !step4Info?.hasRecoveryCodes && !step4Info?.hasEnvRecoveryKey
                        ? tr(
                            language,
                            'Brevo email service is not configured yet and no recovery codes exist. Confirm your admin password once to generate recovery codes.',
                            'ব্রেভো ইমেইল সার্ভিস এখনো সেট করা হয়নি এবং কোনো রিকভারি কোড তৈরি নেই। আপনার অ্যাডমিন পাসওয়ার্ড পুনরায় দিয়ে রিকভারি কোড তৈরি করুন।'
                          )
                        : !step4Info?.emailConfigured
                        ? tr(
                            language,
                            'Brevo API is not configured yet. Enter a saved Admin Recovery Code to unlock the dashboard and set up Brevo in Settings.',
                            'এখনো ব্রেভো এপিআই সেট করা হয়নি। আপনার সংরক্ষিত একটি রিকভারি কোড দিয়ে প্রবেশ করুন ও সেটিংস থেকে ব্রেভো সেট করুন।'
                          )
                        : tr(
                            language,
                            'Enter one of your single-use Admin Recovery Codes (or server recovery key) to unlock the dashboard.',
                            'ড্যাশবোর্ড আনলক করতে আপনার সংরক্ষিত একটি ওয়ান-টাইম রিকভারি কোড লিখুন।'
                          )}
                    </p>
                  </div>

                  {step4Info?.hasRecoveryCodes || step4Info?.hasEnvRecoveryKey ? (
                    <form onSubmit={handleStep4RecoverySubmit} className="space-y-3">
                      <input
                        type="text"
                        required
                        autoFocus
                        value={recoveryCodeInput}
                        onChange={(e) => setRecoveryCodeInput(e.target.value)}
                        placeholder={tr(language, 'XXXX-XXXX-XXXX', 'রিকভারি কোড লিখুন')}
                        className="w-full bg-white border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 font-mono uppercase tracking-wider focus:border-[#11245C] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full py-3 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
                      >
                        {authBusy
                          ? tr(language, 'Verifying Recovery Code...', 'রিকভারি কোড যাচাই হচ্ছে...')
                          : tr(language, 'Verify Recovery Code & Enter', 'রিকভারি কোড যাচাই করে প্রবেশ করুন')}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleStep4BootstrapRecovery} className="space-y-3">
                      <input
                        type="password"
                        required
                        autoFocus
                        value={bootstrapConfirmPassword}
                        onChange={(e) => setBootstrapConfirmPassword(e.target.value)}
                        placeholder={tr(language, 'Re-enter Admin Password', 'পুনরায় অ্যাডমিন পাসওয়ার্ড লিখুন')}
                        className="w-full bg-white border border-zinc-300 px-4 py-3 text-zinc-900 placeholder:text-zinc-400 focus:border-[#11245C] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full py-3 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
                      >
                        {authBusy
                          ? tr(language, 'Generating Recovery Codes...', 'রিকভারি কোড তৈরি হচ্ছে...')
                          : tr(language, 'Generate Recovery Codes & Enter Dashboard', 'রিকভারি কোড তৈরি করে প্রবেশ করুন')}
                      </button>
                    </form>
                  )}

                  {step4Info?.emailConfigured && (
                    <button
                      type="button"
                      onClick={() => {
                        setStepError('');
                        setRecoveryMode(false);
                      }}
                      className="w-full py-2 border border-zinc-300 hover:border-[#11245C] text-zinc-600 font-medium transition-colors"
                    >
                      {tr(language, 'Back to 6-Digit Gmail Code', '৬-ডিজিট জিমেইল কোড যাচাইয়ে ফিরে যান')}
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => resetLoginFlow()}
                className="w-full py-2.5 border border-zinc-300 hover:border-zinc-400 text-zinc-600 font-medium transition-colors"
              >
                {tr(language, 'Start Over', 'আবার শুরু করুন')}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter !== 'All' && o.order_status !== orderStatusFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.toLowerCase();
      return `${o.order_number} ${o.customer_name} ${o.customer_phone} ${o.customer_email}`.toLowerCase().includes(q);
    }
    return true;
  });

  const triggerNativeUrlDownload = (downloadUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
    }, 5000);
  };

  const exportOrdersCsv = () => {
    const header = ['OrderID', 'Customer', 'Phone', 'Country', 'Payment', 'PayStatus', 'Status', 'Total', 'Date'];
    const rows = filteredOrders.map((o) => [
      o.order_number,
      `"${o.customer_name}"`,
      `"${o.customer_phone}"`,
      o.country,
      o.payment_method,
      o.payment_status,
      o.order_status,
      o.final_total,
      o.created_at,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shopnexa-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 15000);
  };

  const handleDownloadBackup = async () => {
    try {
      const ticketRes = await fetch('/api/admin/download-ticket', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ type: 'backup' }),
      });
      if (ticketRes.status === 401 || ticketRes.status === 403) {
        logoutAdmin();
        showToast(tr(language, 'Admin session expired. Please sign in again.', 'অ্যাডমিন সেশন শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।'), 'error');
        return;
      }
      if (ticketRes.ok) {
        const { ticket } = (await ticketRes.json()) as { ticket?: string };
        if (ticket) {
          triggerNativeUrlDownload(
            `/api/admin/backup?ticket=${encodeURIComponent(ticket)}`,
            `shopnexa-backup-${new Date().toISOString().slice(0, 10)}.db`
          );
          showToast(tr(language, 'Database backup download started', 'ডাটাবেজ ব্যাকআপ ডাউনলোড শুরু হয়েছে'), 'success');
          return;
        }
      }
      showToast(tr(language, 'Backup download failed', 'ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে'), 'error');
    } catch {
      showToast(tr(language, 'Backup download failed', 'ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে'), 'error');
    }
  };

  const handleDownloadFullZip = async () => {
    setZipBusy(true);
    try {
      const ticketRes = await fetch('/api/admin/download-ticket', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ type: 'zip' }),
      });
      if (ticketRes.status === 401 || ticketRes.status === 403) {
        logoutAdmin();
        showToast(tr(language, 'Admin session expired. Please sign in again.', 'অ্যাডমিন সেশন শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।'), 'error');
        return;
      }
      if (ticketRes.ok) {
        const { ticket } = (await ticketRes.json()) as { ticket?: string };
        if (ticket) {
          triggerNativeUrlDownload(
            `/api/admin/export-zip?ticket=${encodeURIComponent(ticket)}`,
            `shopnexa-complete-a-to-z-backup-${new Date().toISOString().slice(0, 10)}.zip`
          );
          showToast(
            tr(language, 'Complete A-to-Z Website ZIP download started', 'সম্পূর্ণ ওয়েবসাইটের জিপ ফাইল ডাউনলোড শুরু হয়েছে'),
            'success'
          );
          return;
        }
      }
      showToast(tr(language, 'Full website ZIP export failed', 'সম্পূর্ণ ওয়েবসাইটের জিপ ডাউনলোড ব্যর্থ হয়েছে'), 'error');
    } catch {
      showToast(tr(language, 'Full website ZIP export failed', 'সম্পূর্ণ ওয়েবসাইটের জিপ ডাউনলোড ব্যর্থ হয়েছে'), 'error');
    } finally {
      setZipBusy(false);
    }
  };

  const handleDownloadGithubZip = async () => {
    setGithubZipBusy(true);
    try {
      const ticketRes = await fetch('/api/admin/download-ticket', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ type: 'github-zip' }),
      });
      if (ticketRes.status === 401 || ticketRes.status === 403) {
        logoutAdmin();
        showToast(tr(language, 'Admin session expired. Please sign in again.', 'অ্যাডমিন সেশন শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।'), 'error');
        return;
      }
      if (ticketRes.ok) {
        const { ticket } = (await ticketRes.json()) as { ticket?: string };
        if (ticket) {
          triggerNativeUrlDownload(
            `/api/admin/export-github-zip?ticket=${encodeURIComponent(ticket)}`,
            `shopnexa-github-ready-${new Date().toISOString().slice(0, 10)}.zip`
          );
          showToast(
            tr(
              language,
              'Clean GitHub ZIP download started',
              'গিটহাবে পুশের জন্য পরিষ্কার জিপ ডাউনলোড শুরু হয়েছে'
            ),
            'success'
          );
          return;
        }
      }
      showToast(tr(language, 'Clean GitHub ZIP export failed', 'গিটহাব পরিষ্কার জিপ ডাউনলোড ব্যর্থ হয়েছে'), 'error');
    } catch {
      showToast(tr(language, 'Clean GitHub ZIP export failed', 'গিটহাব পরিষ্কার জিপ ডাউনলোড ব্যর্থ হয়েছে'), 'error');
    } finally {
      setGithubZipBusy(false);
    }
  };

  const handleSelectRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    setRestoreFile(file);
  };

  const handleConfirmRestoreBackup = async () => {
    if (!restoreFile) return;
    setRestoreBusy(true);
    try {
      const formData = new FormData();
      formData.append('database', restoreFile);
      const res = await fetch('/api/admin/restore-backup', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${adminToken}`,
        },
        body: formData,
      });
      if (res.status === 401 || res.status === 403) {
        logoutAdmin();
        showToast(tr(language, 'Admin session expired. Please sign in again.', 'অ্যাডমিন সেশন শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।'), 'error');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(
          translateApiMessage(data?.error, language) ||
            tr(language, 'Failed to restore database backup', 'ডাটাবেজ ব্যাকআপ রিস্টোর করা যায়নি'),
          'error'
        );
        return;
      }
      setRestoreFile(null);
      await Promise.all([loadAllAdminData(), refreshStore(true)]);
      const counts = data?.counts;
      const imgCount = typeof data?.restoredImagesCount === 'number' ? data.restoredImagesCount : 0;
      showToast(
        counts
          ? tr(
              language,
              `Backup restored! Products: ${counts.products}, Orders: ${counts.orders}, Categories: ${counts.categories}${imgCount > 0 ? `, Images: ${imgCount}` : ''}`,
              `ব্যাকআপ রিস্টোর সম্পন্ন! পণ্য: ${counts.products}টি, অর্ডার: ${counts.orders}টি, ক্যাটাগরি: ${counts.categories}টি${imgCount > 0 ? `, ছবি: ${imgCount}টি` : ''}`
            )
          : tr(language, 'Backup restored successfully!', 'ব্যাকআপ সফলভাবে রিস্টোর হয়েছে!'),
        'success'
      );
    } catch {
      showToast(tr(language, 'Backup restore failed', 'ব্যাকআপ রিস্টোর ব্যর্থ হয়েছে'), 'error');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleUploadApkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || apkUploading) return;
    if (!file.name.toLowerCase().endsWith('.apk')) {
      showToast(tr(language, 'Please select a valid .apk file.', 'অনুগ্রহ করে সঠিক .apk ফাইল বেছে নিন।'), 'error');
      return;
    }
    setApkUploading(true);
    try {
      const formData = new FormData();
      formData.append('apk', file);
      const res = await fetch('/api/admin/upload-apk', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${adminToken}`,
        },
        body: formData,
      });
      if (res.status === 401 || res.status === 403) {
        logoutAdmin();
        showToast(tr(language, 'Admin session expired. Please sign in again.', 'অ্যাডমিন সেশন শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।'), 'error');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        showToast(
          translateApiMessage(data?.error, language) ||
            tr(language, 'APK upload failed', '.APK ফাইল আপলোড ব্যর্থ হয়েছে'),
          'error'
        );
        return;
      }
      setSiteForm((prev) => (prev ? { ...prev, android_apk_url: data.url } : prev));
      await refreshStore(true);
      showToast(
        tr(
          language,
          'Android .APK uploaded! Everyone can now download and install it directly.',
          'অ্যান্ড্রয়েড .APK আপলোড সম্পন্ন! এখন ডাউনলোড বাটনে চাপলেই সরাসরি অ্যাপ ফাইল ডাউনলোড হয়ে ইনস্টল করা যাবে।'
        ),
        'success'
      );
    } catch {
      showToast(tr(language, 'APK upload failed', '.APK ফাইল আপলোড ব্যর্থ হয়েছে'), 'error');
    } finally {
      setApkUploading(false);
    }
  };

  const pendingApprovalsCount = pmSubmissions.filter(
    (s) => s.submission_status === 'pending' || s.submission_status === 'processing'
  ).length;

  const navItems: Array<{ id: AdminTab; label: string; icon: any; badge?: number }> = [
    { id: 'overview', label: tr(language, 'Overview', 'ওভারভিউ'), icon: LayoutDashboard },
    { id: 'ai-editor', label: tr(language, 'Gemini AI & Push', 'Gemini AI ও পুশ'), icon: Wand2 },
    {
      id: 'approvals',
      label: tr(language, 'Pending Approvals', 'অপেক্ষমাণ পণ্য'),
      icon: Clock,
      badge: pendingApprovalsCount,
    },
    { id: 'products', label: tr(language, 'Products (Own & Trusted)', 'পণ্য (নিজস্ব ও বিশ্বস্ত)'), icon: Package },
    { id: 'categories', label: tr(language, 'Categories', 'ক্যাটাগরি'), icon: Tag },
    { id: 'affiliates', label: tr(language, 'Trusted Partner Reports', 'বিশ্বস্ত পার্টনার রিপোর্ট'), icon: Link2 },
    { id: 'orders', label: tr(language, 'Orders', 'অর্ডার'), icon: ShoppingCart },
    { id: 'customers', label: tr(language, 'Customers', 'ক্রেতাবৃন্দ'), icon: Users },
    { id: 'shipping', label: tr(language, 'Shipping & Couriers', 'ডেলিভারি জোন ও কুরিয়ার'), icon: Truck },
    { id: 'payments', label: tr(language, 'Payments', 'পেমেন্ট ও লেনদেন'), icon: CreditCard },
    { id: 'coupons', label: tr(language, 'Coupons', 'কুপন কোড'), icon: Tag },
    { id: 'reviews', label: tr(language, 'Reviews & Q&A', 'রিভিউ ও প্রশ্নোত্তর'), icon: MessageSquare },
    { id: 'social', label: tr(language, 'Social Media & Telegram', 'সোশ্যাল মিডিয়া ও টেলিগ্রাম'), icon: Send },
    { id: 'settings', label: tr(language, 'Website, Credentials & Backup', 'ওয়েবসাইট, পাসওয়ার্ড ও ব্যাকআপ'), icon: Settings },
  ];

  const maxChartRev = Math.max(1, ...(analytics?.salesSeries || []).map((s: any) => s.revenue));

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-zinc-800">
      <div className="bg-white text-zinc-900 border-b border-zinc-200 px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#11245C]">
            <BrandWordmark text={tr(language, 'SHOPNEXA MERIDIAN STORE CONTROL CENTER', 'SHOPNEXA MERIDIAN STORE কন্ট্রোল সেন্টার')} />
          </p>
          <h1 className="font-display text-2xl font-semibold text-zinc-900">
            {tr(language, 'Administrator Dashboard', 'অ্যাডমিনিস্ট্রেটর ড্যাশবোর্ড')}
          </h1>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            {adminDisplayName && (
              <p className="text-[11px] font-mono text-zinc-500">
                {tr(language, 'Private Admin Session:', 'প্রাইভেট অ্যাডমিন সেশন:')}{' '}
                <span className="text-[#11245C] font-semibold">{adminDisplayName}</span>
              </p>
            )}
            {adminSessionRemainingSec > 0 && (
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded border ${
                  adminSessionRemainingSec < 300
                    ? 'bg-red-50 border-red-300 text-red-700'
                    : adminSessionRemainingSec < 900
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-[#F5F7FA] border-[#11245C]/25 text-[#11245C]'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {tr(language, 'Session left:', 'সেশন বাকি:')}{' '}
                  {formatSessionTimer(adminSessionRemainingSec)}
                </span>
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 border border-zinc-300 bg-white text-xs font-semibold text-[#11245C]">
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <select
              aria-label={tr(language, 'Select Language', 'ভাষা নির্বাচন করুন')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-transparent text-xs font-semibold text-[#11245C] focus:outline-none cursor-pointer"
            >
              <option value="en" className="bg-white text-zinc-900">English (EN)</option>
              <option value="bn" className="bg-white text-zinc-900">বাংলা (BN)</option>
              <option value="ar" className="bg-white text-zinc-900">العربية (AR)</option>
              <option value="es" className="bg-white text-zinc-900">Español (ES)</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'home', section: 'all' })}
            className="px-3 py-2 border border-zinc-300 hover:border-[#11245C] text-zinc-600 hover:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#11245C]" />
            <span>{tr(language, 'View Main Store', 'মেইন পেজ দেখুন')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGithubModal(true)}
            className="px-3.5 py-2 border border-[#11245C]/40 bg-white hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{tr(language, 'Sign In GitHub & Push', 'গিটহাবে সাইন ইন ও পুশ')}</span>
          </button>
          <PWAInstallButton variant="header" alwaysVisible includeAdminInLink label={tr(language, 'Download App', 'অ্যাপ ডাউনলোড')} />
          <button
            type="button"
            disabled={zipBusy}
            onClick={() => void handleDownloadFullZip()}
            className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>
              {zipBusy
                ? tr(language, 'Preparing ZIP...', 'জিপ প্রস্তুত হচ্ছে...')
                : tr(language, 'Download Full Website ZIP (A–Z)', 'সম্পূর্ণ ওয়েবসাইট ব্যাকআপ জিপ')}
            </span>
          </button>
          <button
            type="button"
            onClick={logoutAdmin}
            className="px-4 py-2 border border-zinc-300 hover:border-[#11245C] text-zinc-600 hover:text-zinc-900 text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{tr(language, 'Sign Out Admin', 'সাইন আউট')}</span>
          </button>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full px-4 py-2.5 text-left text-xs font-semibold flex items-center gap-2.5 border transition-colors ${
                  active
                    ? 'bg-[#11245C] text-white border-[#11245C]'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:border-[#11245C]/50 hover:text-zinc-900'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-white' : 'text-[#11245C]'}`} />
                <span className="flex-1">{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold tabular-nums rounded-full ${
                      active ? 'bg-white text-[#11245C]' : 'bg-[#E11D48] text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {storageStats && storageStats.storage_persistent === false && (
            <div className="bg-red-50 border border-red-200 p-4 text-xs space-y-1.5">
              <div className="flex items-center gap-2 text-red-800 font-semibold">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                <span>
                  {tr(
                    language,
                    'IMPORTANT: Render Free Disk Resets on Sleep/Restart — Connect Free Neon/Supabase Cloud DB!',
                    'জরুরি সতর্কতা: রেন্ডার ফ্রি ডিস্ক রিস্টার্ট হলে মুছে যায় — ফ্রি নিওন বা সুপাবেস ক্লাউড ডাটাবেজ যুক্ত করুন!'
                  )}
                </span>
              </div>
              <p className="text-red-700 leading-relaxed">
                {tr(
                  language,
                  'To keep every product & photo FOREVER for free even when Render sleeps or restarts: create a free PostgreSQL database on neon.tech or supabase.com, copy the connection string, and add it in Render → Environment as DATABASE_URL. Once set, products & images auto-sync and auto-restore permanently!',
                  'সার্ভার বন্ধ বা রিস্টার্ট হলেও ফ্রি-তেই সব প্রোডাক্ট ও ছবি আজীবন স্থায়ী রাখতে নিওন বা সুপাবেসে ফ্রি অ্যাকাউন্ট খুলে ক্লাউড ডাটাবেজ লিংক কপি করুন এবং রেন্ডারের এনভায়রনমেন্ট ভ্যারিয়েবল অংশে ডাটাবেজ লিংক হিসেবে সেভ করুন। এরপর থেকে রিস্টার্ট হলেও কোনো প্রোডাক্ট আর মুছবে না।'
                )}
              </p>
            </div>
          )}

          {pendingApprovalsCount > 0 && tab !== 'approvals' && (
            <div className="bg-amber-50 border border-amber-300 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-amber-900 font-semibold">
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {tr(
                    language,
                    `${pendingApprovalsCount} uploaded product(s) waiting for your approval!`,
                    `${pendingApprovalsCount}টি আপলোড করা পণ্য আপনার অনুমোদনের অপেক্ষায় ঝুলে আছে!`
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTab('approvals')}
                className="px-3.5 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
              >
                {tr(language, 'Review & Accept', 'দেখুন ও একসেপ্ট করুন')}
              </button>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {tab === 'overview' && analytics && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-semibold text-zinc-900">
                  {tr(language, 'Marketplace Overview', 'মার্কেটপ্লেস ওভারভিউ')}
                </h2>
                <select
                  value={daysFilter}
                  onChange={(e) => setDaysFilter(Number(e.target.value))}
                  className="border border-zinc-300 bg-white text-zinc-900 px-3 py-1.5 text-xs font-semibold focus:border-[#11245C] focus:outline-none"
                >
                  <option value={7} className="bg-white text-zinc-900">{tr(language, 'Last 7 Days', 'গত ৭ দিন')}</option>
                  <option value={30} className="bg-white text-zinc-900">{tr(language, 'Last 30 Days', 'গত ৩০ দিন')}</option>
                  <option value={90} className="bg-white text-zinc-900">{tr(language, 'Last 90 Days', 'গত ৯০ দিন')}</option>
                  <option value={365} className="bg-white text-zinc-900">{tr(language, 'Last 365 Days', 'গত ৩৬৫ দিন')}</option>
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 text-xs">
                {[
                  { label: tr(language, 'Total Revenue', 'মোট আয়'), val: formatPrice(analytics.metrics.totalRevenue) },
                  { label: tr(language, 'Total Sales', 'মোট বিক্রয় সংখ্যা'), val: analytics.metrics.totalSales },
                  { label: tr(language, 'Total Orders', 'মোট অর্ডার'), val: analytics.metrics.totalOrders },
                  { label: tr(language, 'Pending Orders', 'অপেক্ষমাণ অর্ডার'), val: analytics.metrics.pendingOrders },
                  { label: tr(language, 'Confirmed Orders', 'নিশ্চিত অর্ডার'), val: analytics.metrics.confirmedOrders },
                  { label: tr(language, 'Delivered Orders', 'ডেলিভারি সম্পন্ন'), val: analytics.metrics.deliveredOrders },
                  { label: tr(language, 'Cancelled Orders', 'বাতিল অর্ডার'), val: analytics.metrics.cancelledOrders },
                  { label: tr(language, 'Total Registered', 'মোট রেজিস্ট্রেশন'), val: analytics.metrics.totalCustomers },
                  { label: tr(language, 'Registered Today', 'আজকের রেজিস্ট্রেশন'), val: analytics.metrics.registeredToday ?? 0 },
                  { label: tr(language, 'Logged-In Users', 'লগইন করা ইউজার'), val: analytics.metrics.loggedInCustomers ?? 0 },
                  { label: tr(language, 'Total Logins', 'মোট লগইন সংখ্যা'), val: analytics.metrics.totalLogins ?? 0 },
                  { label: tr(language, 'Logins Today', 'আজকের লগইন'), val: analytics.metrics.loginsToday ?? 0 },
                  { label: tr(language, 'Total Products', 'মোট পণ্য'), val: analytics.metrics.totalProducts },
                  { label: tr(language, 'Pending Approvals', 'অপেক্ষমাণ পণ্য'), val: pendingApprovalsCount },
                  { label: tr(language, 'Own Products', 'নিজস্ব পণ্য'), val: analytics.metrics.ownProductCount },
                  { label: tr(language, 'Trusted Products', 'বিশ্বস্ত পণ্য'), val: analytics.metrics.affiliateProductCount },
                  { label: tr(language, 'Total Direct Stock', 'মোট নিজস্ব স্টক'), val: analytics.metrics.totalStock },
                  { label: tr(language, 'Low Stock Alerts', 'কম স্টক সতর্কতা'), val: analytics.metrics.lowStockCount },
                  { label: tr(language, 'Trusted Clicks', 'বিশ্বস্ত ক্লিক'), val: analytics.metrics.affiliateClicks },
                ].map((m) => (
                  <div key={m.label} className="bg-white border border-zinc-200 p-4">
                    <p className="text-zinc-500">{m.label}</p>
                    <p className="text-lg font-mono tabular-nums font-semibold text-zinc-900 mt-1">{m.val}</p>
                  </div>
                ))}
              </div>

              {/* SVG Sales & Clicks Chart */}
              <div className="bg-white border border-zinc-200 p-6 space-y-4">
                <h3 className="text-sm font-semibold text-zinc-900">
                  {tr(language, 'Sales Revenue & Activity Timeline', 'বিক্রয় আয় ও কার্যক্রমের সময়রেখা')}
                </h3>
                {analytics.salesSeries.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-8 text-center">
                    {tr(
                      language,
                      'No order or trusted partner click activity recorded in this period yet.',
                      'এই সময়কালে এখনো কোনো অর্ডার বা বিশ্বস্ত পার্টনার ক্লিক রেকর্ড হয়নি।'
                    )}
                  </p>
                ) : (
                  <div className="h-44 flex items-end gap-2 border-b border-l border-zinc-300 p-3 overflow-x-auto">
                    {analytics.salesSeries.map((pt: any) => {
                      const heightPct = Math.max(8, Math.round((pt.revenue / maxChartRev) * 100));
                      return (
                        <div key={pt.date} className="flex-1 min-w-[36px] flex flex-col items-center gap-1">
                          <span className="text-[10px] font-mono text-zinc-600">
                            {pt.orders}{tr(language, 'o', 'অ')}/{pt.clicks}{tr(language, 'c', 'ক')}
                          </span>
                          <div
                            title={`${pt.date}: $${pt.revenue}`}
                            className="w-full max-w-[32px] bg-[#11245C] hover:bg-[#0B1A44] transition-colors"
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-[10px] font-mono text-zinc-500">{pt.date.slice(5)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-zinc-200 p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-zinc-900">
                    {tr(language, 'Low Stock Direct Products', 'কম স্টকের নিজস্ব পণ্যসমূহ')}
                  </h3>
                  {analytics.lowStockProducts.length === 0 ? (
                    <p className="text-zinc-500">
                      {tr(language, 'All direct products are adequately stocked.', 'সব নিজস্ব পণ্যে পর্যাপ্ত স্টক রয়েছে।')}
                    </p>
                  ) : (
                    analytics.lowStockProducts.map((p: Product) => (
                      <div key={p.id} className="flex justify-between py-2 border-b border-zinc-200">
                        <span className="font-medium text-zinc-700">{getLocalizedProductContent(p, language).name}</span>
                        <span className="font-mono text-red-700 font-semibold">
                          {p.total_stock} {tr(language, 'left', 'টি বাকি')}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="bg-white border border-zinc-200 p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-zinc-900">
                    {tr(language, 'Recent Orders', 'সাম্প্রতিক অর্ডারসমূহ')}
                  </h3>
                  {analytics.recentOrders.length === 0 ? (
                    <p className="text-zinc-500">
                      {tr(language, 'No direct orders placed yet.', 'এখনো কোনো সরাসরি অর্ডার আসেনি।')}
                    </p>
                  ) : (
                    analytics.recentOrders.map((o: Order) => (
                      <div key={o.id} className="flex justify-between py-2 border-b border-zinc-200">
                        <div>
                          <span className="font-mono font-semibold text-zinc-900">{o.order_number}</span>
                          <span className="text-zinc-500 ml-2">{o.customer_name}</span>
                        </div>
                        <span className="font-mono font-semibold text-[#11245C]">{formatPrice(o.final_total)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'ai-editor' && adminToken && (
            <AdminAiEditorPanel
              adminToken={adminToken}
              language={language}
              onRefreshStore={() => refreshStore(true)}
              onSessionExpired={logoutAdmin}
            />
          )}

          {tab === 'approvals' && adminToken && (
            <AdminApprovalsTab
              adminToken={adminToken}
              submissions={pmSubmissions}
              pmConfig={pmConfig}
              onRefresh={loadAllAdminData}
              onRefreshStore={() => refreshStore(true)}
            />
          )}

          {/* 2. PRODUCTS */}
          {tab === 'products' && (() => {
            const q = prodSearch.trim().toLowerCase();
            const filteredAdminProducts = adminProducts.filter((p) => {
              if (prodTypeFilter !== 'all' && p.product_type !== prodTypeFilter) return false;
              if (prodStatusFilter !== 'all' && p.status !== prodStatusFilter) return false;
              if (prodCategoryFilter !== 'all' && p.category_id !== prodCategoryFilter) return false;
              if (q) {
                const loc = p.translations?.[language] || (language === 'bn' ? p.bn_translation : null);
                const hay = `${p.name} ${loc?.name || ''} ${p.bn_translation?.name || ''} ${p.product_code} ${p.sku} ${p.brand} ${p.category_name || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            });
            const totalProdPages = Math.max(1, Math.ceil(filteredAdminProducts.length / prodPageSize));
            const safeProdPage = Math.min(prodPage, totalProdPages);
            const prodStart = (safeProdPage - 1) * prodPageSize;
            const visibleAdminProducts = filteredAdminProducts.slice(prodStart, prodStart + prodPageSize);
            const allVisibleSelected =
              visibleAdminProducts.length > 0 &&
              visibleAdminProducts.every((p) => selectedProductIds.includes(p.id));

            const toggleSelectAllVisible = () => {
              const visibleIds = visibleAdminProducts.map((p) => p.id);
              if (allVisibleSelected) {
                const visSet = new Set(visibleIds);
                setSelectedProductIds((prev) => prev.filter((id) => !visSet.has(id)));
              } else {
                setSelectedProductIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
              }
            };

            const handleBulkStatusUpdate = async (newStatus: 'active' | 'draft') => {
              if (selectedProductIds.length === 0 || bulkActionBusy) return;
              setBulkActionBusy(true);
              try {
                const res = await fetch('/api/admin/products/bulk-status', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${adminToken}`,
                  },
                  body: JSON.stringify({ ids: selectedProductIds, status: newStatus }),
                });
                const d = await res.json().catch(() => ({}));
                if (res.ok) {
                  setSelectedProductIds([]);
                  await Promise.all([loadAllAdminData(), refreshStore(true)]);
                  const updatedN = d.updatedCount ?? d.updated ?? 0;
                  showToast(
                    newStatus === 'active'
                      ? tr(language, `${updatedN} product(s) published LIVE!`, `${updatedN}টি পণ্য মেইন পেজে লাইভ হয়েছে!`)
                      : tr(language, `${updatedN} product(s) moved to Draft`, `${updatedN}টি পণ্য খসড়ায় নেওয়া হয়েছে`),
                    'success'
                  );
                } else {
                  showToast(
                    translateApiMessage(d.error, language) ||
                      tr(language, 'Bulk status update failed', 'স্ট্যাটাস পরিবর্তন ব্যর্থ হয়েছে'),
                    'error'
                  );
                }
              } finally {
                setBulkActionBusy(false);
              }
            };

            return (
            <div className="bg-white border border-zinc-200 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-zinc-900">
                    {tr(language, 'Products Management', 'পণ্য ব্যবস্থাপনা')}
                  </h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {tr(
                      language,
                      'Unlimited capacity · Smart compressed media storage · Search, filter, duplicate & bulk-manage products effortlessly.',
                      'সীমাহীন পণ্য আপলোড · স্বয়ংক্রিয় ছবি অপ্টিমাইজেশন ও স্টোরেজ মনিটর · সহজেই সার্চ, কপি, এডিট ও একসাথে ডিলিট করুন।'
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/admin/upload-diagnostics', {
                        headers: { Authorization: `Bearer ${adminToken}` },
                      });
                      const d = await res.json();
                      if (res.ok && d.ok) {
                        showToast(
                          tr(
                            language,
                            `Upload System Ready: DB & Storage OK · Unlimited Capacity · ${d.categories_count} categories, ${d.products_count} products`,
                            `সিস্টেম সচল: ডাটাবেজ ও ছবি স্টোরেজ ঠিক আছে · সীমাহীন পণ্য ক্ষমতা · ${d.categories_count}টি ক্যাটাগরি, ${d.products_count}টি পণ্য`
                          ),
                          'success'
                        );
                      } else {
                        showToast(
                          tr(
                            language,
                            `Diagnostic Warning: DB=${d.db_connected ? 'OK' : 'Error'}, Uploads=${d.uploads_writable ? 'OK' : 'Error'}`,
                            `সমস্যা পাওয়া গেছে: ডাটাবেজ=${d.db_connected ? 'সচল' : 'ত্রুটি'}, ফাইল ফোল্ডার=${d.uploads_writable ? 'সচল' : 'ত্রুটি'}`
                          ),
                          'error'
                        );
                      }
                    }}
                    className="px-3.5 py-2 bg-emerald-50 border border-emerald-300 hover:border-emerald-500 text-emerald-700 text-xs font-semibold transition-colors"
                  >
                    {tr(language, 'Check Upload System', 'আপলোড সিস্টেম পরীক্ষা')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingProduct({ open: true, product: null, cloneFrom: null, defaultType: 'own' })}
                    className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{tr(language, 'Upload Own Product', 'নিজস্ব পণ্য আপলোড')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingProduct({ open: true, product: null, cloneFrom: null, defaultType: 'affiliate' })}
                    className="px-4 py-2 bg-[#F5F7FA] border border-[#11245C]/40 hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{tr(language, 'Upload Trusted Partner Product', 'বিশ্বস্ত পার্টনার পণ্য আপলোড')}</span>
                  </button>
                  {adminProducts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(true)}
                      className="px-3.5 py-2 bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{tr(language, 'Delete All Products', 'সব পণ্য ডিলিট')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Unlimited Capacity & Real Persistent Storage Telemetry Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F5F7FA] border border-zinc-200 p-3.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <Package className="w-4 h-4 text-[#11245C] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] text-zinc-500">{tr(language, 'Product Capacity', 'পণ্য আপলোড ক্ষমতা')}</p>
                    <p className="font-mono font-semibold text-zinc-900">
                      {storageStats?.total_products ?? adminProducts.length} / ∞ {tr(language, 'Unlimited', 'সীমাহীন')}
                    </p>
                    <p className="text-[10px] text-emerald-700">
                      {storageStats?.active_products ?? adminProducts.filter((x) => x.status !== 'draft').length} {tr(language, 'Live', 'লাইভ')} ·{' '}
                      {tr(language, 'Permanent / Timed', 'স্থায়ী বা নির্ধারিত মেয়াদ')}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <HardDrive className="w-4 h-4 text-[#11245C] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] text-zinc-500">{tr(language, 'Used Storage (Media + DB)', 'ব্যবহৃত স্টোরেজ (ছবি + ডাটাবেজ)')}</p>
                    <p className="font-mono font-semibold text-zinc-900">
                      {formatBytes(
                        storageStats?.used_bytes ??
                          (storageStats ? (storageStats.media_bytes || 0) + (storageStats.db_bytes || 0) : 0)
                      )}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {storageStats?.media_files_count ?? 0} {tr(language, 'files · Unlimited images', 'টি ফাইল · সীমাহীন ছবি')}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Shield className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] text-zinc-500">{tr(language, 'Product Lifetime Policy', 'পণ্য সংরক্ষণ নিয়ম')}</p>
                    <p className="font-mono font-semibold text-emerald-700">
                      {tr(language, 'Permanent or Scheduled', 'স্থায়ী অথবা নির্ধারিত মেয়াদ')}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {tr(language, `DB: ${formatBytes(storageStats?.db_bytes)} · WAL Sync`, `ডাটাবেজ: ${formatBytes(storageStats?.db_bytes)}`)}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Globe className={`w-4 h-4 shrink-0 mt-0.5 ${storageStats?.storage_persistent === false ? 'text-red-700' : storageStats?.storage_mode === 'cloud_postgres' ? 'text-emerald-700' : 'text-[#11245C]'}`} />
                  <div>
                    <p className="text-[11px] text-zinc-500">
                      {storageStats?.storage_mode === 'cloud_postgres'
                        ? tr(language, 'Permanent Cloud Storage', 'স্থায়ী ক্লাউড স্টোরেজ')
                        : tr(language, 'Remaining Server Disk', 'অবশিষ্ট খালি স্টোরেজ')}
                    </p>
                    {storageStats?.storage_mode === 'cloud_postgres' ? (
                      <>
                        <p className="font-mono font-semibold text-emerald-700">
                          {tr(language, 'Cloud PostgreSQL Active', 'ক্লাউড ডাটাবেজ সক্রিয়')}
                        </p>
                        <p className="text-[10px] text-emerald-700">
                          {language === 'bn'
                            ? tr(language, 'Auto-synced & permanent across restarts', 'অটো-সিঙ্ক চালু · রিস্টার্টেও মুছবে না')
                            : storageStats.cloud_db?.provider || 'Auto-synced & permanent across restarts'}
                        </p>
                      </>
                    ) : storageStats?.storage_persistent === false ? (
                      <>
                        <p className="font-mono font-semibold text-red-700">
                          {tr(language, 'Temporary (Ephemeral)', 'অস্থায়ী (রিস্টার্টে মুছবে)')}
                        </p>
                        <p className="text-[10px] text-red-700">
                          {tr(language, 'Set DATABASE_URL (Neon/Supabase) in Render', 'রেন্ডারে ক্লাউড ডাটাবেজ লিংক যুক্ত করুন')}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-mono font-semibold text-zinc-900">
                          {storageStats?.disk_free_bytes != null
                            ? formatBytes(storageStats.disk_free_bytes)
                            : tr(language, 'Unavailable', 'তথ্য নেই')}
                        </p>
                        <p className="text-[10px] text-zinc-500">
                          {storageStats?.disk_total_bytes != null
                            ? tr(
                                language,
                                `of ${formatBytes(storageStats.disk_total_bytes)} total · Max ${storageStats?.max_file_size_mb ?? 20}MB/file`,
                                `মোট ${formatBytes(storageStats.disk_total_bytes)} এর মধ্যে · সর্বোচ্চ ${storageStats?.max_file_size_mb ?? 20} মেগাবাইট`
                              )
                            : tr(language, `Max ${storageStats?.max_file_size_mb ?? 20}MB / file`, `প্রতি ফাইল সর্বোচ্চ ${storageStats?.max_file_size_mb ?? 20} মেগাবাইট`)}
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {confirmDeleteAll && (
                <div className="border border-red-200 bg-red-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <p className="text-red-800 font-semibold">
                    {tr(
                      language,
                      'Are you sure you want to delete all un-ordered products from your store?',
                      'আপনি কি নিশ্চিতভাবে সব পণ্য মুছে ফেলে একটি একদম নতুন শূন্য স্টোর শুরু করতে চান?'
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={async () => {
                        setBulkDeleting(true);
                        try {
                          const res = await fetch('/api/admin/products/all', {
                            method: 'DELETE',
                            headers: { Authorization: `Bearer ${adminToken}` },
                          });
                          if (res.ok) {
                            setConfirmDeleteAll(false);
                            setSelectedProductIds([]);
                            await Promise.all([loadAllAdminData(), refreshStore(true)]);
                            showToast(
                              tr(language, 'All products deleted cleanly!', 'সব পণ্য সফলভাবে মুছে ফেলা হয়েছে!'),
                              'success'
                            );
                          } else {
                            showToast(tr(language, 'Could not delete products', 'পণ্যগুলো মুছে ফেলা যায়নি'), 'error');
                          }
                        } finally {
                          setBulkDeleting(false);
                        }
                      }}
                      className="px-4 py-1.5 bg-red-600 hover:bg-red-500 text-white font-semibold"
                    >
                      {bulkDeleting
                        ? tr(language, 'Deleting...', 'মুছে ফেলা হচ্ছে...')
                        : tr(language, 'Confirm Delete All', 'হ্যাঁ, সব মুছুন')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() => setConfirmDeleteAll(false)}
                      className="px-3 py-1.5 border border-zinc-300 text-zinc-600 hover:text-zinc-900"
                    >
                      {tr(language, 'Cancel', 'বাতিল')}
                    </button>
                  </div>
                </div>
              )}

              {/* Search, Filters & Page Size Controls */}
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder={tr(language, 'Search products by name, code, SKU, brand...', 'নাম, পণ্য কোড বা ব্র্যান্ড দিয়ে খুঁজুন...')}
                    className="w-full bg-[#F5F7FA] border border-zinc-300 text-zinc-900 placeholder:text-zinc-400 pl-8 pr-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>
                <select
                  value={prodTypeFilter}
                  onChange={(e) => setProdTypeFilter(e.target.value as 'all' | 'own' | 'affiliate')}
                  className="bg-[#F5F7FA] border border-zinc-300 text-zinc-900 px-2.5 py-2 focus:border-[#11245C] focus:outline-none"
                >
                  <option value="all" className="bg-white text-zinc-900">{tr(language, 'All Types', 'সব ধরন')}</option>
                  <option value="own" className="bg-white text-zinc-900">{tr(language, 'Own Products', 'নিজস্ব পণ্য')}</option>
                  <option value="affiliate" className="bg-white text-zinc-900">{tr(language, 'Trusted Partner', 'বিশ্বস্ত পার্টনার')}</option>
                </select>
                <select
                  value={prodStatusFilter}
                  onChange={(e) => setProdStatusFilter(e.target.value as 'all' | 'active' | 'draft' | 'out_of_stock')}
                  className="bg-[#F5F7FA] border border-zinc-300 text-zinc-900 px-2.5 py-2 focus:border-[#11245C] focus:outline-none"
                >
                  <option value="all" className="bg-white text-zinc-900">{tr(language, 'All Statuses', 'সব অবস্থা')}</option>
                  <option value="active" className="bg-white text-zinc-900">{tr(language, 'Active (Live)', 'সক্রিয় (লাইভ)')}</option>
                  <option value="draft" className="bg-white text-zinc-900">{tr(language, 'Draft (Hidden)', 'খসড়া (গোপন)')}</option>
                  <option value="out_of_stock" className="bg-white text-zinc-900">{tr(language, 'Out of Stock', 'স্টক শেষ')}</option>
                </select>
                <select
                  value={prodCategoryFilter === 'all' ? 'all' : String(prodCategoryFilter)}
                  onChange={(e) => setProdCategoryFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                  className="bg-[#F5F7FA] border border-zinc-300 text-zinc-900 px-2.5 py-2 max-w-[180px] focus:border-[#11245C] focus:outline-none"
                >
                  <option value="all" className="bg-white text-zinc-900">{tr(language, 'All Categories', 'সব ক্যাটাগরি')}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id} className="bg-white text-zinc-900">
                      {translateCategory(c.name, language)}
                    </option>
                  ))}
                </select>
                <select
                  value={prodPageSize}
                  onChange={(e) => setProdPageSize(Number(e.target.value) as 25 | 50 | 100)}
                  className="bg-[#F5F7FA] border border-zinc-300 text-zinc-900 px-2.5 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                >
                  <option value={25} className="bg-white text-zinc-900">25 / {tr(language, 'page', 'পৃষ্ঠা')}</option>
                  <option value={50} className="bg-white text-zinc-900">50 / {tr(language, 'page', 'পৃষ্ঠা')}</option>
                  <option value={100} className="bg-white text-zinc-900">100 / {tr(language, 'page', 'পৃষ্ঠা')}</option>
                </select>
              </div>

              {/* Multi-Select Bulk Action Bar */}
              {selectedProductIds.length > 0 && (
                <div className="border border-[#11245C]/30 bg-[#11245C]/5 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-[#11245C] font-mono">
                    {tr(language, `${selectedProductIds.length} product(s) selected`, `${selectedProductIds.length}টি পণ্য নির্বাচিত`)}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => void handleBulkStatusUpdate('active')}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                    >
                      {tr(language, 'Publish Selected', 'নির্বাচিতগুলো লাইভ করুন')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => void handleBulkStatusUpdate('draft')}
                      className="px-3 py-1.5 border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold"
                    >
                      {tr(language, 'Set Draft', 'খসড়া করুন')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => setConfirmBulkDeleteSelected(true)}
                      className="px-3 py-1.5 bg-red-700 hover:bg-red-600 text-white font-semibold flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{tr(language, 'Delete Selected', 'নির্বাচিত মুছুন')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => {
                        setSelectedProductIds([]);
                        setConfirmBulkDeleteSelected(false);
                      }}
                      className="px-2.5 py-1.5 border border-zinc-300 text-zinc-600 hover:text-zinc-900"
                    >
                      {tr(language, 'Clear', 'বাতিল')}
                    </button>
                  </div>
                </div>
              )}

              {confirmBulkDeleteSelected && selectedProductIds.length > 0 && (
                <div className="border border-red-200 bg-red-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-red-800 font-semibold">
                    {tr(
                      language,
                      `Delete ${selectedProductIds.length} selected product(s)? (Products attached to existing orders will be preserved automatically.)`,
                      `নির্বাচিত ${selectedProductIds.length}টি পণ্য কি মুছে ফেলতে চান? (পুরোনো অর্ডারে থাকা পণ্য স্বয়ংক্রিয়ভাবে সুরক্ষিত থাকবে।)`
                    )}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={async () => {
                        setBulkActionBusy(true);
                        try {
                          const res = await fetch('/api/admin/products/bulk-delete', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${adminToken}`,
                            },
                            body: JSON.stringify({ ids: selectedProductIds }),
                          });
                          const d = await res.json().catch(() => ({}));
                          if (res.ok) {
                            setConfirmBulkDeleteSelected(false);
                            setSelectedProductIds([]);
                            await Promise.all([loadAllAdminData(), refreshStore(true)]);
                            const deletedN = d.deletedCount ?? d.deleted ?? 0;
                            const skippedN = Array.isArray(d.skippedOrderIds) ? d.skippedOrderIds.length : (d.skipped_ordered ?? 0);
                            showToast(
                              tr(
                                language,
                                `Deleted ${deletedN} product(s)${skippedN ? `, ${skippedN} kept (has orders)` : ''}`,
                                `${deletedN}টি পণ্য মুছে ফেলা হয়েছে${skippedN ? `, ${skippedN}টি অর্ডার থাকায় রাখা হয়েছে` : ''}`
                              ),
                              'success'
                            );
                          } else {
                            showToast(
                              translateApiMessage(d.error, language) ||
                                tr(language, 'Bulk delete failed', 'ডিলিট করা যায়নি'),
                              'error'
                            );
                          }
                        } finally {
                          setBulkActionBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white font-semibold"
                    >
                      {bulkActionBusy
                        ? tr(language, 'Deleting...', 'মুছে ফেলা হচ্ছে...')
                        : tr(language, 'Confirm Delete Selected', 'হ্যাঁ, নির্বাচিত মুছুন')}
                    </button>
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => setConfirmBulkDeleteSelected(false)}
                      className="px-3 py-1.5 border border-zinc-300 text-zinc-600 hover:text-zinc-900"
                    >
                      {tr(language, 'Cancel', 'বাতিল')}
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-zinc-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F5F7FA] text-[#11245C] border-b border-zinc-200">
                    <tr>
                      <th className="px-3 py-2.5 w-8">
                        <input
                          type="checkbox"
                          aria-label={tr(language, 'Select all on page', 'পৃষ্ঠার সব পণ্য নির্বাচন করুন')}
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          className="accent-[#11245C]"
                        />
                      </th>
                      <th className="px-3 py-2.5">{tr(language, 'Image / Code', 'ছবি / কোড')}</th>
                      <th className="px-3 py-2.5">{tr(language, 'Product Name', 'পণ্যের নাম')}</th>
                      <th className="px-3 py-2.5">{tr(language, 'Main Page Status', 'মেইন পেজ অবস্থা')}</th>
                      <th className="px-3 py-2.5">{tr(language, 'Price (Saved Currency)', 'দাম (আসল কারেন্সি)')}</th>
                      <th className="px-3 py-2.5">{tr(language, 'Colors / Sizes / Var', 'রঙ / সাইজ / ভ্যারিয়েন্ট')}</th>
                      <th className="px-3 py-2.5">{tr(language, 'Stock', 'স্টক')}</th>
                      <th className="px-3 py-2.5 text-right">{tr(language, 'Actions', 'অ্যাকশন')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {visibleAdminProducts.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-zinc-500">
                          {adminProducts.length === 0
                            ? tr(
                                language,
                                'No products yet. Click "Upload Own Product" above to add your first live product.',
                                'কোনো পণ্য নেই — উপরের "নিজস্ব পণ্য আপলোড" বাটনে চাপ দিয়ে আপনার নিজের পণ্য যোগ করুন।'
                              )
                            : tr(
                                language,
                                'No products match the current search or filters.',
                                'আপনার সার্চ বা ফিল্টারের সাথে মিলে এমন কোনো পণ্য পাওয়া যায়নি।'
                              )}
                        </td>
                      </tr>
                    ) : (
                      visibleAdminProducts.map((p) => {
                        const isLiveOnMainPage = p.status !== 'draft';
                        const isSelected = selectedProductIds.includes(p.id);
                        return (
                          <tr key={p.id} className={`hover:bg-[#F5F7FA] ${isSelected ? 'bg-[#11245C]/5' : ''}`}>
                            <td className="px-3 py-2.5">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() =>
                                  setSelectedProductIds((prev) =>
                                    prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                  )
                                }
                                className="accent-[#11245C]"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 bg-white border border-zinc-300 overflow-hidden shrink-0">
                                  <SmartImage src={p.images?.[0]} alt={p.name} className="w-full h-full object-cover" />
                                </div>
                                <span className="font-mono text-zinc-500 text-[11px]">{p.product_code}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-zinc-900">{getLocalizedProductContent(p, language).name}</div>
                              <div className="text-[10px] text-zinc-500">
                                <BrandWordmark text={p.brand || 'SHOPNEXA MERIDIAN STORE'} /> · {translateCategory(p.category_name, language)}
                              </div>
                              <div className="mt-1 flex items-center gap-1.5 text-[10px] font-mono text-[#11245C]">
                                <Link2 className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[160px]" title={getProductDirectUrl(p.id)}>
                                  {getProductDirectPath(p.id)}
                                </span>
                              </div>
                              {p.expires_at ? (
                                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-50 border border-amber-300 text-[10px] text-amber-800 font-medium">
                                  <Clock className="w-2.5 h-2.5 shrink-0" />
                                  <span>
                                    {tr(
                                      language,
                                      `Auto-deletes: ${new Date(p.expires_at).toLocaleDateString('en-US', {
                                        year: 'numeric',
                                        month: 'short',
                                        day: 'numeric',
                                      })}${
                                        p.validity_value && (p.validity_unit === 'months' || p.validity_unit === 'years')
                                          ? ` (${p.validity_value} ${
                                              p.validity_unit === 'years'
                                                ? p.validity_value === 1
                                                  ? 'Year'
                                                  : 'Years'
                                                : p.validity_value === 1
                                                ? 'Month'
                                                : 'Months'
                                            })`
                                          : ''
                                      }`,
                                      `মেয়াদ শেষ: ${new Date(p.expires_at).toLocaleDateString('bn-BD', {
                                        year: 'numeric',
                                        month: 'short',
                                        day: 'numeric',
                                      })}${
                                        p.validity_value && (p.validity_unit === 'months' || p.validity_unit === 'years')
                                          ? ` (${p.validity_value.toLocaleString('bn-BD')} ${
                                              p.validity_unit === 'years' ? 'বছর' : 'মাস'
                                            })`
                                          : ''
                                      }`
                                    )}
                                  </span>
                                </div>
                              ) : (
                                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-50 border border-emerald-200 text-[10px] text-emerald-700 font-medium">
                                  <Clock className="w-2.5 h-2.5 shrink-0" />
                                  <span>{tr(language, 'Validity: Permanent', 'মেয়াদ: স্থায়ী')}</span>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-zinc-600 space-y-1">
                              <div className={`uppercase font-semibold ${p.product_type === 'affiliate' ? 'text-[#11245C]' : 'text-zinc-900'}`}>
                                {p.product_type === 'affiliate'
                                  ? tr(language, 'Trusted Partner', 'বিশ্বস্ত পার্টনার')
                                  : tr(language, 'Own Product', 'নিজস্ব পণ্য')}
                              </div>
                              <div className={`text-[10px] font-semibold ${isLiveOnMainPage ? 'text-emerald-700' : 'text-amber-800'}`}>
                                {isLiveOnMainPage ? (
                                  p.status === 'out_of_stock' ? (
                                    tr(language, 'Live (Out of Stock)', 'মেইন পেজে (স্টক শেষ)')
                                  ) : p.product_type === 'affiliate' ? (
                                    tr(language, 'Live · Buy Now -> AliExpress ✓', 'লাইভ · এখনই কিনুন -> আলিএক্সপ্রেস ✓')
                                  ) : (
                                    <BrandWordmark text={tr(language, 'Live · SHOPNEXA MERIDIAN STORE Checkout ✓', 'লাইভ · নিজস্ব চেকআউট ✓')} />
                                  )
                                ) : (
                                  tr(language, 'Draft (Hidden from Main Page)', 'খসড়া — মেইন পেজে নেই')
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextStatus = isLiveOnMainPage ? 'draft' : 'active';
                                  const res = await fetch(`/api/admin/products/${p.id}`, {
                                    method: 'PUT',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      Authorization: `Bearer ${adminToken}`,
                                    },
                                    body: JSON.stringify({ status: nextStatus }),
                                  });
                                  if (res.ok) {
                                    await Promise.all([loadAllAdminData(), refreshStore(true)]);
                                    showToast(
                                      nextStatus === 'active'
                                        ? tr(language, `"${p.name}" is now LIVE!`, `"${p.name}" এখন লাইভ হয়েছে!`)
                                        : tr(language, `"${p.name}" set to Draft`, `"${p.name}" খসড়া করা হয়েছে`),
                                      'success'
                                    );
                                  } else {
                                    const d = await res.json().catch(() => ({}));
                                    showToast(
                                      translateApiMessage(d.error, language) ||
                                        tr(language, 'Status update failed', 'আপডেট ব্যর্থ হয়েছে'),
                                      'error'
                                    );
                                  }
                                }}
                                className={`px-2 py-0.5 text-[10px] font-semibold border transition-colors ${
                                  isLiveOnMainPage
                                    ? 'border-zinc-300 text-zinc-600 hover:border-amber-500 hover:text-amber-900'
                                    : 'border-emerald-600 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white'
                                }`}
                              >
                                {isLiveOnMainPage
                                  ? tr(language, 'Move to Draft', 'খসড়া করুন')
                                  : tr(language, 'Publish Live', 'লাইভ করুন')}
                              </button>
                              {p.product_type === 'affiliate' && p.affiliate_url && (
                                <div>
                                  <a
                                    href={p.affiliate_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[10px] font-mono text-[#11245C] hover:underline inline-flex items-center gap-1 max-w-[180px] truncate"
                                    title={p.affiliate_url}
                                  >
                                    <span className="truncate">{p.affiliate_url}</span>
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                  </a>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-900">
                              <div>{formatPrice(p.sale_price || p.selling_price, p.currency || 'USD')}</div>
                              <div className="text-[10px] text-zinc-500">
                                {tr(language, 'Saved:', 'সংরক্ষিত:')} {(p.sale_price || p.selling_price).toLocaleString()} {getCurrencyLabel(p.currency || 'USD', language)}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-600">
                              {p.total_colors} {tr(language, 'col', 'রঙ')} / {p.total_sizes} {tr(language, 'sz', 'সাইজ')} / {p.total_variations} {tr(language, 'var', 'ভ্যার')}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-900">{p.total_stock}</td>
                            <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={async () => {
                                  const directUrl = getProductDirectUrl(p.id);
                                  const ok = await copyTextToClipboard(directUrl);
                                  showToast(
                                    ok
                                      ? tr(
                                          language,
                                          `Direct ad link copied for "${p.name}"!`,
                                          `"${p.name}" পণ্যের সরাসরি বিজ্ঞাপন লিংক কপি হয়েছে!`
                                        )
                                      : directUrl,
                                    ok ? 'success' : 'info'
                                  );
                                }}
                                title={getProductDirectUrl(p.id)}
                                className="text-[#11245C] hover:text-zinc-900 inline-flex items-center gap-1"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                                <span>{tr(language, 'Ad Link', 'লিংক কপি')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingProduct({
                                    open: true,
                                    product: null,
                                    cloneFrom: p,
                                    defaultType: p.product_type,
                                  })
                                }
                                title={tr(language, 'Duplicate / Clone Product', 'এই পণ্যের কপি তৈরি করুন')}
                                className="text-zinc-600 hover:text-[#0B1A44] inline-flex items-center gap-1"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>{tr(language, 'Copy', 'কপি')}</span>
                              </button>
                              {isLiveOnMainPage && (
                                <button
                                  type="button"
                                  onClick={() => navigate({ page: 'product', productId: p.id })}
                                  className="text-[#11245C] hover:text-zinc-900 inline-flex items-center gap-1"
                                  title={tr(language, 'Open on Website', 'ওয়েবসাইটে দেখুন')}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{tr(language, 'View', 'দেখুন')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await fetch(`/api/admin/products/${p.id}/verify`, {
                                    headers: { Authorization: `Bearer ${adminToken}` },
                                  });
                                  const v = await res.json();
                                  const passedCount = (v.checks || []).filter((c: any) => c.passed).length;
                                  showToast(
                                    v.passed
                                      ? tr(
                                          language,
                                          `10-point check passed (${passedCount}/10) — Product #${p.id} ready!`,
                                          `১০-পয়েন্ট যাচাই সফল (${passedCount}/১০) — পণ্য #${p.id} সব ঠিক আছে!`
                                        )
                                      : tr(
                                          language,
                                          `Check warning (${passedCount}/10): ${(v.checks || []).filter((c: any) => !c.passed).map((c: any) => c.label).join(', ')}`,
                                          `যাচাই সতর্কতা (${passedCount}/১০): ${(v.checks || []).filter((c: any) => !c.passed).map((c: any) => c.label).join(', ')}`
                                        ),
                                    v.passed ? 'success' : 'error'
                                  );
                                }}
                                className="text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                              >
                                <span>{tr(language, 'Verify', 'যাচাই')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingProduct({
                                    open: true,
                                    product: p,
                                    cloneFrom: null,
                                    defaultType: p.product_type,
                                  })
                                }
                                className="text-zinc-600 hover:text-[#0B1A44] inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>{tr(language, 'Edit', 'এডিট')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await fetch(`/api/admin/products/${p.id}`, {
                                    method: 'DELETE',
                                    headers: { Authorization: `Bearer ${adminToken}` },
                                  });
                                  if (res.ok) {
                                    showToast(tr(language, 'Product deleted successfully', 'পণ্যটি সফলভাবে মুছে ফেলা হয়েছে'), 'success');
                                    await loadAllAdminData();
                                    await refreshStore(true);
                                  } else {
                                    const d = await res.json();
                                    showToast(
                                      translateApiMessage(d.error, language) ||
                                        tr(language, 'Cannot delete product', 'পণ্য মুছে ফেলা যায়নি'),
                                      'error'
                                    );
                                  }
                                }}
                                className="text-red-700 hover:text-red-800 inline-flex items-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-zinc-500">
                <span className="font-mono tabular-nums">
                  {filteredAdminProducts.length === 0
                    ? tr(language, 'Showing 0 products', '০টি পণ্য')
                    : tr(
                        language,
                        `Showing ${prodStart + 1}–${Math.min(prodStart + visibleAdminProducts.length, filteredAdminProducts.length)} of ${filteredAdminProducts.length} product(s)`,
                        `মোট ${filteredAdminProducts.length}টি পণ্যের মধ্যে ${prodStart + 1}–${Math.min(prodStart + visibleAdminProducts.length, filteredAdminProducts.length)} দেখাচ্ছে`
                      )}
                </span>
                {totalProdPages > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeProdPage <= 1}
                      onClick={() => setProdPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1.5 border border-zinc-300 bg-[#F5F7FA] text-zinc-600 hover:border-[#11245C] disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>{tr(language, 'Prev', 'আগে')}</span>
                    </button>
                    <span className="px-2 font-mono tabular-nums text-zinc-900">
                      {safeProdPage} / {totalProdPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeProdPage >= totalProdPages}
                      onClick={() => setProdPage((p) => Math.min(totalProdPages, p + 1))}
                      className="px-2.5 py-1.5 border border-zinc-300 bg-[#F5F7FA] text-zinc-600 hover:border-[#11245C] disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <span>{tr(language, 'Next', 'পরের')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
            );
          })()}

          {/* 3. CATEGORIES */}
          {tab === 'categories' && (
            <div className="bg-white border border-zinc-200 p-6 space-y-6 text-xs">
              <h2 className="font-display text-2xl font-semibold text-zinc-900">
                {tr(language, 'Categories Management', 'ক্যাটাগরি ব্যবস্থাপনা')} ({categories.length})
              </h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/admin/categories', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                    body: JSON.stringify({ name: newCategoryName, is_featured: true }),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (res.ok) {
                    setNewCategoryName('');
                    await Promise.all([loadAllAdminData(), refreshStore(true)]);
                    showToast(tr(language, 'Category added', 'নতুন ক্যাটাগরি যোগ হয়েছে'), 'success');
                  } else {
                    showToast(
                      translateApiMessage(d.error, language) ||
                        tr(language, 'Failed to add category', 'ক্যাটাগরি যোগ করা যায়নি'),
                      'error'
                    );
                  }
                }}
                className="flex gap-2 max-w-md"
              >
                <input
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder={tr(language, 'New category name', 'নতুন ক্যাটাগরির নাম')}
                  className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                />
                <button type="submit" className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold">
                  {tr(language, 'Add Category', 'ক্যাটাগরি যোগ করুন')}
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {categories.map((cat) => (
                  <div key={cat.id} className="border border-zinc-200 bg-[#F5F7FA] p-3 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-zinc-900">{translateCategory(cat.name, language)}</p>
                      <p className="text-zinc-500 font-mono">
                        {cat.product_count ?? 0} {tr(language, 'products', 'টি পণ্য')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch(`/api/admin/categories/${cat.id}`, {
                          method: 'DELETE',
                          headers: { Authorization: `Bearer ${adminToken}` },
                        });
                        if (res.ok) {
                          await Promise.all([loadAllAdminData(), refreshStore(true)]);
                          showToast(tr(language, 'Category deleted', 'ক্যাটাগরি মুছে ফেলা হয়েছে'), 'success');
                        } else {
                          const d = await res.json().catch(() => ({}));
                          showToast(
                            translateApiMessage(d.error, language) ||
                              tr(language, 'Remove products in this category first', 'প্রথমে এই ক্যাটাগরির পণ্যগুলো সরান'),
                            'error'
                          );
                        }
                      }}
                      className="text-zinc-500 hover:text-red-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. ALIEXPRESS AFFILIATE PRODUCTS & REPORTS */}
          {tab === 'affiliates' && (
            <div className="bg-white border border-zinc-200 p-6 space-y-6 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-zinc-900">
                    {tr(language, 'Trusted Partner Products & Click Reports', 'বিশ্বস্ত পার্টনার পণ্য ও ক্লিক রিপোর্ট')}
                  </h2>
                  <p className="text-zinc-600 mt-0.5">
                    <BrandWordmark
                      text={tr(
                        language,
                        'Active Trusted Partner products appear live on SHOPNEXA MERIDIAN STORE. Clicking Buy Now redirects shoppers directly to your partner link.',
                        'সক্রিয় বিশ্বস্ত পার্টনার পণ্যগুলো ওয়েবসাইটে লাইভ প্রদর্শিত হয় এবং ক্রেতা এখনই কিনুন চাপলে সরাসরি আপনার পার্টনার লিংকে চলে যায়।'
                      )}
                    />
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProduct({ open: true, product: null, defaultType: 'affiliate' })}
                  className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold"
                >
                  {tr(language, '+ Add Trusted Partner Product', '+ বিশ্বস্ত পার্টনার পণ্য যোগ')}
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="font-semibold text-sm text-zinc-900">
                  {tr(language, 'Your Trusted Partner Products', 'আপনার বিশ্বস্ত পার্টনার পণ্যসমূহ')} ({adminProducts.filter((p) => p.product_type === 'affiliate').length})
                </h3>
                <div className="overflow-x-auto border border-zinc-200">
                  <table className="w-full text-left">
                    <thead className="bg-[#F5F7FA] text-[#11245C] border-b border-zinc-200">
                      <tr>
                        <th className="px-3 py-2">{tr(language, 'Code', 'কোড')}</th>
                        <th className="px-3 py-2">{tr(language, 'Product', 'পণ্য')}</th>
                        <th className="px-3 py-2">{tr(language, 'Price', 'দাম')}</th>
                        <th className="px-3 py-2">{tr(language, 'Trusted Partner Link', 'বিশ্বস্ত পার্টনার লিংক')}</th>
                        <th className="px-3 py-2 text-right">{tr(language, 'Actions', 'অ্যাকশন')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {adminProducts.filter((p) => p.product_type === 'affiliate').length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-zinc-500">
                            {tr(language, 'No trusted partner products added yet.', 'এখনো কোনো বিশ্বস্ত পার্টনার পণ্য যোগ করা হয়নি।')}
                          </td>
                        </tr>
                      ) : (
                        adminProducts
                          .filter((p) => p.product_type === 'affiliate')
                          .map((p) => (
                            <tr key={p.id} className="hover:bg-[#F5F7FA]">
                              <td className="px-3 py-2.5 font-mono text-zinc-500">{p.product_code}</td>
                              <td className="px-3 py-2.5">
                                <div className="font-semibold text-zinc-900">{getLocalizedProductContent(p, language).name}</div>
                                {p.expires_at ? (
                                  <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-50 border border-amber-300 text-[10px] text-amber-800 font-medium">
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                    <span>
                                      {tr(
                                        language,
                                        `Auto-deletes: ${new Date(p.expires_at).toLocaleDateString('en-US', {
                                          year: 'numeric',
                                          month: 'short',
                                          day: 'numeric',
                                        })}`,
                                        `মেয়াদ শেষ: ${new Date(p.expires_at).toLocaleDateString('bn-BD', {
                                          year: 'numeric',
                                          month: 'short',
                                          day: 'numeric',
                                        })}`
                                      )}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-50 border border-emerald-200 text-[10px] text-emerald-700 font-medium">
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                    <span>{tr(language, 'Validity: Permanent', 'মেয়াদ: স্থায়ী')}</span>
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-900">
                                {formatPrice(p.sale_price || p.selling_price, p.currency || 'USD')}
                              </td>
                              <td className="px-3 py-2.5 max-w-xs truncate">
                                {p.affiliate_url ? (
                                  <a
                                    href={p.affiliate_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#11245C] hover:underline inline-flex items-center gap-1 font-mono"
                                  >
                                    <span>{tr(language, 'Open Trusted Link', 'বিশ্বস্ত লিংক খুলুন')}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                ) : (
                                  <span className="text-zinc-500">{tr(language, 'No URL', 'কোনো লিংক নেই')}</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const directUrl = getProductDirectUrl(p.id);
                                    const ok = await copyTextToClipboard(directUrl);
                                    showToast(
                                      ok
                                        ? tr(
                                            language,
                                            `Direct ad link copied for "${p.name}"!`,
                                            `"${p.name}" পণ্যের সরাসরি বিজ্ঞাপন লিংক কপি হয়েছে!`
                                          )
                                        : directUrl,
                                      ok ? 'success' : 'info'
                                    );
                                  }}
                                  title={getProductDirectUrl(p.id)}
                                  className="text-[#11245C] hover:text-zinc-900 inline-flex items-center gap-1"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                  <span>{tr(language, 'Ad Link', 'লিংক কপি')}</span>
                                </button>
                                {p.status !== 'draft' && (
                                  <button
                                    type="button"
                                    onClick={() => navigate({ page: 'product', productId: p.id })}
                                    className="text-emerald-700 hover:text-zinc-900 inline-flex items-center gap-1"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>{tr(language, 'View', 'দেখুন')}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEditingProduct({ open: true, product: p, defaultType: 'affiliate' })}
                                  className="text-zinc-600 hover:text-[#0B1A44] inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{tr(language, 'Edit', 'এডিট')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await fetch(`/api/admin/products/${p.id}`, {
                                      method: 'DELETE',
                                      headers: { Authorization: `Bearer ${adminToken}` },
                                    });
                                    if (res.ok) {
                                      await loadAllAdminData();
                                      await refreshStore();
                                    } else {
                                      const d = await res.json();
                                      showToast(d.error || tr(language, 'Cannot delete', 'মুছে ফেলা যায়নি'), 'error');
                                    }
                                  }}
                                  className="text-red-700 hover:text-red-800 inline-flex items-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="overflow-x-auto border border-zinc-200">
                <table className="w-full text-left">
                  <thead className="bg-[#F5F7FA] text-[#11245C] border-b border-zinc-200">
                    <tr>
                      <th className="px-3 py-2">{tr(language, 'Code', 'কোড')}</th>
                      <th className="px-3 py-2">{tr(language, 'Product', 'পণ্য')}</th>
                      <th className="px-3 py-2">{tr(language, 'Trusted Partner URL', 'বিশ্বস্ত পার্টনার লিংক')}</th>
                      <th className="px-3 py-2 text-right">{tr(language, 'Tracked Clicks', 'মোট ক্লিক')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {affiliateReports.byProduct.map((row: any) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2 font-mono text-zinc-500">{row.product_code}</td>
                        <td className="px-3 py-2 font-semibold text-zinc-900">{row.name}</td>
                        <td className="px-3 py-2 font-mono truncate max-w-xs">
                          {row.affiliate_url ? (
                            <a
                              href={row.affiliate_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#11245C] hover:underline"
                            >
                              {row.affiliate_url}
                            </a>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-right font-semibold text-zinc-900">{row.click_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="font-semibold text-zinc-900 mb-2">
                  {tr(language, 'Recent Trusted Click Log', 'সাম্প্রতিক বিশ্বস্ত ক্লিক তালিকা')} ({affiliateReports.clicks.length})
                </h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {affiliateReports.clicks.map((c: any) => (
                    <div key={c.id} className="border border-zinc-200 bg-[#F5F7FA] p-2.5 flex justify-between">
                      <span className="text-zinc-700">{c.product_name} ({[c.selected_color, c.selected_size].filter(Boolean).join(', ') || tr(language, 'Default', 'ডিফল্ট')})</span>
                      <span className="font-mono text-zinc-500">{c.clicked_at}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. ORDERS */}
          {tab === 'orders' && (
            <div className="bg-white border border-zinc-200 p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-semibold text-zinc-900">
                  {tr(language, 'Orders Management', 'অর্ডার ব্যবস্থাপনা')} ({filteredOrders.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder={tr(language, 'Search Order ID, customer...', 'অর্ডার আইডি, ক্রেতা খুঁজুন...')}
                    className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-1.5 focus:border-[#11245C] focus:outline-none"
                  />
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="border border-zinc-300 px-3 py-1.5 bg-[#F5F7FA] text-zinc-900 focus:border-[#11245C] focus:outline-none"
                  >
                    <option value="All" className="bg-white text-zinc-900">{tr(language, 'All Statuses', 'সকল অবস্থা')}</option>
                    {['Pending', 'Confirmed', 'Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Returned', 'Refunded'].map((s) => (
                      <option key={s} value={s} className="bg-white text-zinc-900">{translateOrderStatus(s, language)}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={exportOrdersCsv}
                    className="px-3 py-1.5 border border-zinc-300 hover:border-[#11245C] text-zinc-600 hover:text-zinc-900 font-semibold flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{tr(language, 'Export CSV', 'সিএসভি ডাউনলোড')}</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-zinc-200">
                <table className="w-full text-left">
                  <thead className="bg-[#F5F7FA] text-[#11245C] border-b border-zinc-200">
                    <tr>
                      <th className="px-3 py-2">{tr(language, 'Order ID', 'অর্ডার আইডি')}</th>
                      <th className="px-3 py-2">{tr(language, 'Customer', 'ক্রেতা')}</th>
                      <th className="px-3 py-2">{tr(language, 'Payment', 'পেমেন্ট')}</th>
                      <th className="px-3 py-2">{tr(language, 'Total', 'মোট')}</th>
                      <th className="px-3 py-2">{tr(language, 'Order Status', 'অর্ডারের অবস্থা')}</th>
                      <th className="px-3 py-2 text-right">{tr(language, 'Manage', 'ব্যবস্থাপনা')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#F5F7FA]">
                        <td className="px-3 py-2.5 font-mono font-semibold text-zinc-900">{o.order_number}</td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-zinc-900">{o.customer_name}</p>
                          <p className="text-zinc-500">{o.customer_phone} · {translateCountry(o.country, language)}</p>
                        </td>
                        <td className="px-3 py-2.5 uppercase text-zinc-600">
                          {translatePaymentGatewayName(o.payment_method, o.payment_method, language)} ({translatePaymentStatus(o.payment_status, language)})
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-zinc-900">{formatPrice(o.final_total)}</td>
                        <td className="px-3 py-2.5 font-semibold text-[#11245C]">{translateOrderStatus(o.order_status, language)}</td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(o)}
                            className="px-3 py-1 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
                          >
                            {tr(language, 'Inspect / Update', 'বিস্তারিত / আপডেট')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedOrder && (
                <div className="border-2 border-[#11245C]/30 p-5 space-y-4 bg-[#F5F7FA] text-zinc-800">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold font-mono text-zinc-900">
                      {tr(language, 'Manage Order', 'অর্ডার ব্যবস্থাপনা')} {selectedOrder.order_number}
                    </h3>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => window.print()} className="px-3 py-1 border border-zinc-300 bg-white hover:border-[#11245C] text-zinc-600 hover:text-zinc-900 flex items-center gap-1">
                        <Printer className="w-3.5 h-3.5" />
                        <span>{tr(language, 'Print Invoice', 'ইনভয়েস প্রিন্ট')}</span>
                      </button>
                      <button type="button" onClick={() => setSelectedOrder(null)} className="px-2 py-1 border border-zinc-300 bg-white hover:border-zinc-400 text-zinc-600">
                        {tr(language, 'Close', 'বন্ধ')}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <p className="font-semibold text-zinc-900">{tr(language, 'Customer & Delivery Address', 'ক্রেতা ও বিস্তারিত ডেলিভারি ঠিকানা')}</p>
                      <p className="text-zinc-700 font-semibold">
                        {selectedOrder.customer_name} · <span className="font-mono text-[#11245C]">{selectedOrder.customer_phone}</span>
                        {selectedOrder.alt_phone ? ` (${tr(language, 'Alt:', 'বিকল্প:')} ${selectedOrder.alt_phone})` : ''}
                      </p>
                      <p className="text-zinc-600 leading-relaxed">
                        {formatDetailedAddress(selectedOrder.address, language) || tr(language, 'No address details provided', 'ঠিকানার বিস্তারিত দেওয়া হয়নি')}
                      </p>
                      {selectedOrder.address?.landmark && (
                        <p className="text-zinc-500">
                          {tr(language, 'Landmark:', 'পরিচিত স্থান:')} {selectedOrder.address.landmark}
                        </p>
                      )}
                      {selectedOrder.address?.instructions && (
                        <p className="text-zinc-500">
                          {tr(language, 'Delivery Note:', 'ডেলিভারি নির্দেশনা:')} {selectedOrder.address.instructions}
                        </p>
                      )}
                      {selectedOrder.notes && (
                        <p className="text-zinc-500">
                          {tr(language, 'Order Note:', 'অর্ডার নোট:')} {selectedOrder.notes}
                        </p>
                      )}
                      {selectedOrder.transaction_id && (
                        <p className="font-mono text-[#11245C] mt-1">
                          {tr(language, 'Transaction ID:', 'ট্রানজেকশন আইডি:')} {selectedOrder.transaction_id}
                        </p>
                      )}
                      {selectedOrder.items && selectedOrder.items.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-zinc-200 space-y-1">
                          <p className="font-semibold text-zinc-700">{tr(language, 'Ordered Products', 'অর্ডারকৃত পণ্যসমূহ')}</p>
                          {selectedOrder.items.map((item) => (
                            <div key={item.id} className="flex items-center justify-between gap-2 text-[11px] text-zinc-600">
                              <span className="truncate">
                                {item.product_name} × {item.quantity}
                                {[item.color_name, item.size_label, item.model_name].filter(Boolean).length > 0
                                  ? ` (${[item.color_name, item.size_label, item.model_name].filter(Boolean).join(' / ')})`
                                  : ''}
                              </span>
                              <span className="font-mono text-zinc-900 shrink-0">{formatPrice(item.line_total)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Order Status', 'অর্ডারের অবস্থা')}</label>
                        <select
                          value={selectedOrder.order_status}
                          onChange={(e) => setSelectedOrder({ ...selectedOrder, order_status: e.target.value as any })}
                          className="w-full border border-zinc-300 bg-white text-zinc-900 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                        >
                          {['Pending', 'Confirmed', 'Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Returned', 'Refunded'].map((s) => (
                            <option key={s} value={s} className="bg-white text-zinc-900">{translateOrderStatus(s, language)}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Payment Status', 'পেমেন্টের অবস্থা')}</label>
                        <select
                          value={selectedOrder.payment_status}
                          onChange={(e) => setSelectedOrder({ ...selectedOrder, payment_status: e.target.value as any })}
                          className="w-full border border-zinc-300 bg-white text-zinc-900 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                        >
                          {['pending', 'verified', 'paid', 'failed', 'refunded'].map((s) => (
                            <option key={s} value={s} className="bg-white text-zinc-900">{translatePaymentStatus(s, language)}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Courier Service', 'কুরিয়ার সার্ভিস')}</label>
                        <select
                          value={selectedOrder.courier_id ?? ''}
                          onChange={(e) =>
                            setSelectedOrder({ ...selectedOrder, courier_id: e.target.value ? Number(e.target.value) : null })
                          }
                          className="w-full border border-zinc-300 bg-white text-zinc-900 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                        >
                          <option value="" className="bg-white text-zinc-900">{tr(language, 'Select Courier', 'কুরিয়ার নির্বাচন করুন')}</option>
                          {shippingData.couriers.map((c) => (
                            <option key={c.id} value={c.id} className="bg-white text-zinc-900">
                              {translateCourierName(c.name, language)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Tracking Number', 'ট্র্যাকিং নম্বর')}</label>
                        <input
                          type="text"
                          value={selectedOrder.tracking_number}
                          onChange={(e) => setSelectedOrder({ ...selectedOrder, tracking_number: e.target.value })}
                          className="w-full border border-zinc-300 bg-white text-zinc-900 px-2 py-1.5 font-mono focus:border-[#11245C] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/admin/orders/${selectedOrder.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                        body: JSON.stringify(selectedOrder),
                      });
                      if (res.ok) {
                        showToast(tr(language, 'Order updated', 'অর্ডার তথ্য আপডেট হয়েছে'), 'success');
                        await loadAllAdminData();
                      }
                    }}
                    className="px-5 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors"
                  >
                    {tr(language, 'Save Order Update', 'অর্ডার আপডেট সংরক্ষণ করুন')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 6. CUSTOMERS */}
          {tab === 'customers' && (() => {
            const totalRegistered = customers.length;
            const loggedInUsersCount = customers.filter((c) => Number(c.login_count || 0) > 0).length;
            const totalLoginsCount = customers.reduce((sum, c) => sum + Number(c.login_count || 0), 0);
            const todayKey = new Date().toISOString().slice(0, 10);
            const registeredTodayCount =
              analytics?.metrics?.registeredToday ??
              customers.filter((c) => typeof c.created_at === 'string' && c.created_at.slice(0, 10) === todayKey).length;
            const loginsTodayCount = analytics?.metrics?.loginsToday ?? 0;

            return (
              <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-2xl font-semibold text-zinc-900">
                    {tr(language, 'Customers & Login Activity', 'ক্রেতাবৃন্দ, রেজিস্ট্রেশন ও লগইন')} ({totalRegistered})
                  </h2>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-zinc-200 bg-[#F5F7FA] p-4">
                    <p className="text-zinc-500 font-medium">{tr(language, 'Total Registered', 'মোট রেজিস্ট্রেশন')}</p>
                    <p className="text-2xl font-mono tabular-nums font-bold text-[#11245C] mt-1">{totalRegistered}</p>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      {tr(language, `Today: ${registeredTodayCount}`, `আজ নতুন: ${registeredTodayCount}`)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-[#F5F7FA] p-4">
                    <p className="text-zinc-500 font-medium">{tr(language, 'Logged-In Users', 'লগইন করা ইউজার')}</p>
                    <p className="text-2xl font-mono tabular-nums font-bold text-emerald-700 mt-1">{loggedInUsersCount}</p>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      {tr(language, 'Distinct customers signed in', 'কমপক্ষে ১ বার লগইন করেছেন')}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-[#F5F7FA] p-4">
                    <p className="text-zinc-500 font-medium">{tr(language, 'Total Logins', 'মোট লগইন সংখ্যা')}</p>
                    <p className="text-2xl font-mono tabular-nums font-bold text-zinc-900 mt-1">{totalLoginsCount}</p>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      {tr(language, `Today: ${loginsTodayCount}`, `আজকের লগইন: ${loginsTodayCount}`)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-200 bg-[#F5F7FA] p-4">
                    <p className="text-zinc-500 font-medium">{tr(language, 'Active Accounts', 'সক্রিয় অ্যাকাউন্ট')}</p>
                    <p className="text-2xl font-mono tabular-nums font-bold text-zinc-900 mt-1">
                      {customers.filter((c) => c.status === 'active').length}
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      {tr(
                        language,
                        `Suspended: ${customers.filter((c) => c.status !== 'active').length}`,
                        `স্থগিত: ${customers.filter((c) => c.status !== 'active').length}`
                      )}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto border border-zinc-200 rounded-xl">
                  <table className="w-full text-left">
                    <thead className="bg-[#F5F7FA] text-[#11245C] border-b border-zinc-200">
                      <tr>
                        <th className="px-3 py-2.5">{tr(language, 'Customer', 'ক্রেতা')}</th>
                        <th className="px-3 py-2.5">{tr(language, 'Contact', 'যোগাযোগ')}</th>
                        <th className="px-3 py-2.5">{tr(language, 'Registered', 'রেজিস্ট্রেশন')}</th>
                        <th className="px-3 py-2.5">{tr(language, 'Logins', 'লগইন তথ্য')}</th>
                        <th className="px-3 py-2.5">{tr(language, 'Orders / Spent', 'অর্ডার / মোট খরচ')}</th>
                        <th className="px-3 py-2.5">{tr(language, 'Status', 'অবস্থা')}</th>
                        <th className="px-3 py-2.5 text-right">{tr(language, 'Action', 'অ্যাকশন')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {customers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                            {tr(language, 'No registered customers yet.', 'এখনো কোনো ক্রেতা রেজিস্টার করেনি।')}
                          </td>
                        </tr>
                      ) : (
                        customers.map((c) => (
                          <tr key={c.id} className="hover:bg-[#F5F7FA]">
                            <td className="px-3 py-2.5 font-semibold text-zinc-900">{c.name}</td>
                            <td className="px-3 py-2.5 text-zinc-600">{c.email}{c.phone ? ` · ${c.phone}` : ''}</td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-600 whitespace-nowrap">
                              {c.created_at ? new Date(c.created_at.includes('T') ? c.created_at : `${c.created_at}Z`).toLocaleString() : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-zinc-600 whitespace-nowrap">
                              <span className="font-mono font-semibold text-zinc-900">
                                {Number(c.login_count || 0)} {tr(language, 'logins', 'বার')}
                              </span>
                              {c.last_login_at ? (
                                <span className="block text-[10px] font-mono text-zinc-500">
                                  {new Date(c.last_login_at.includes('T') ? c.last_login_at : `${c.last_login_at}Z`).toLocaleString()}
                                </span>
                              ) : (
                                <span className="block text-[10px] text-zinc-400">
                                  {tr(language, 'Registered only', 'শুধু রেজিস্টার করেছে')}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-zinc-600">
                              {c.order_count} {tr(language, 'orders', 'টি অর্ডার')} · {formatPrice(c.total_spent)}
                            </td>
                            <td className="px-3 py-2.5 uppercase font-semibold text-[#11245C]">
                              {c.status === 'active' ? tr(language, 'Active', 'সক্রিয়') : tr(language, 'Suspended', 'স্থগিত')}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  const next = c.status === 'active' ? 'suspended' : 'active';
                                  await fetch(`/api/admin/customers/${c.id}/status`, {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                                    body: JSON.stringify({ status: next }),
                                  });
                                  await loadAllAdminData();
                                }}
                                className="px-3 py-1 rounded-lg border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 transition-colors"
                              >
                                {c.status === 'active' ? tr(language, 'Suspend', 'স্থগিত করুন') : tr(language, 'Activate', 'সক্রিয় করুন')}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* 7. SHIPPING & COURIERS */}
          {tab === 'shipping' && (
            <div className="space-y-6 text-xs">
              <div className="bg-white border border-zinc-200 p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-zinc-900">
                  {tr(language, 'Shipping Zones', 'ডেলিভারি জোনসমূহ')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {shippingData.zones.map((z) => (
                    <div key={z.id} className="border border-zinc-200 bg-[#F5F7FA] p-3 space-y-1">
                      <div className="flex justify-between font-semibold text-zinc-900">
                        <span>{translateShippingZoneName(z.name, language)}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch(`/api/admin/shipping-zones/${z.id}`, {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${adminToken}` },
                            });
                            if (res.ok) {
                              await Promise.all([loadAllAdminData(), refreshStore(true)]);
                              showToast(tr(language, 'Shipping zone deleted', 'ডেলিভারি জোন মুছে ফেলা হয়েছে'), 'success');
                            } else {
                              const d = await res.json().catch(() => ({}));
                              showToast(
                                translateApiMessage(d.error, language) ||
                                  tr(language, 'Failed to delete shipping zone', 'ডেলিভারি জোন মুছে ফেলা যায়নি'),
                                'error'
                              );
                            }
                          }}
                          className="text-red-700 hover:text-red-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-zinc-600">
                        {translateCountry(z.country, language)} · {translateDistrict(z.district, language)}
                        {z.area ? ` · ${z.area}` : ''}
                      </p>
                      <p className="font-mono text-[#11245C]">
                        {tr(language, 'Fee:', 'চার্জ:')} {formatPrice(z.base_fee)} · {tr(language, 'Free >', 'ফ্রি >')} {formatPrice(z.free_shipping_threshold)}
                      </p>
                      <p className="text-zinc-500">{translateEstimatedDelivery(z.estimated_days, language)}</p>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await fetch('/api/admin/shipping-zones', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                      body: JSON.stringify(newZone),
                    });
                    const d = await res.json().catch(() => ({}));
                    if (res.ok) {
                      setNewZone({
                        name: '',
                        country: 'Bangladesh',
                        district: '',
                        area: '',
                        base_fee: 2,
                        free_shipping_threshold: 100,
                        estimated_days: '2–4 Business Days',
                      });
                      await Promise.all([loadAllAdminData(), refreshStore(true)]);
                      showToast(tr(language, 'Shipping zone added', 'নতুন ডেলিভারি জোন যোগ হয়েছে'), 'success');
                    } else {
                      showToast(
                        translateApiMessage(d.error, language) ||
                          tr(language, 'Failed to add shipping zone', 'ডেলিভারি জোন যোগ করা যায়নি'),
                        'error'
                      );
                    }
                  }}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-zinc-200"
                >
                  <input type="text" required placeholder={tr(language, 'Zone Name', 'জোনের নাম')} value={newZone.name} onChange={(e) => setNewZone({ ...newZone, name: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="text" required placeholder={tr(language, 'Country', 'দেশ')} value={newZone.country} onChange={(e) => setNewZone({ ...newZone, country: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="text" placeholder={tr(language, 'District (optional)', 'জেলা (ঐচ্ছিক)')} value={newZone.district} onChange={(e) => setNewZone({ ...newZone, district: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="text" placeholder={tr(language, 'Area / Upazila (optional)', 'এলাকা / উপজেলা (ঐচ্ছিক)')} value={newZone.area} onChange={(e) => setNewZone({ ...newZone, area: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="number" step="0.01" min="0" placeholder={tr(language, 'Fee USD', 'চার্জ (ডলার)')} value={newZone.base_fee} onChange={(e) => setNewZone({ ...newZone, base_fee: Number(e.target.value) })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="number" step="0.01" min="0" placeholder={tr(language, 'Free Shipping Over ($)', 'ফ্রি ডেলিভারি সীমা ($)')} value={newZone.free_shipping_threshold} onChange={(e) => setNewZone({ ...newZone, free_shipping_threshold: Number(e.target.value) })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="text" placeholder={tr(language, 'Estimated Days', 'সম্ভাব্য সময় (দিন)')} value={newZone.estimated_days} onChange={(e) => setNewZone({ ...newZone, estimated_days: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <button type="submit" className="px-4 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold">
                    {tr(language, 'Add Zone', 'জোন যোগ করুন')}
                  </button>
                </form>
              </div>

              <div className="bg-white border border-zinc-200 p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold text-zinc-900">
                  {tr(language, 'Courier Services', 'কুরিয়ার সার্ভিসসমূহ')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {shippingData.couriers.map((c) => (
                    <div key={c.id} className="border border-zinc-200 bg-[#F5F7FA] p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-zinc-900">{translateCourierName(c.name, language)}</p>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch(`/api/admin/couriers/${c.id}`, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                                body: JSON.stringify({ ...c, is_active: !c.is_active }),
                              });
                              if (res.ok) {
                                await loadAllAdminData();
                                showToast(
                                  !c.is_active
                                    ? tr(language, 'Courier activated', 'কুরিয়ার চালু হয়েছে')
                                    : tr(language, 'Courier paused', 'কুরিয়ার বিরতিতে রাখা হয়েছে'),
                                  'success'
                                );
                              } else {
                                showToast(tr(language, 'Failed to update courier', 'কুরিয়ার আপডেট ব্যর্থ হয়েছে'), 'error');
                              }
                            }}
                            className={`px-2 py-0.5 text-[10px] font-semibold border ${
                              c.is_active
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                : 'border-zinc-300 bg-white text-zinc-500'
                            }`}
                          >
                            {c.is_active ? tr(language, 'Active', 'চালু') : tr(language, 'Paused', 'বন্ধ')}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch(`/api/admin/couriers/${c.id}`, {
                                method: 'DELETE',
                                headers: { Authorization: `Bearer ${adminToken}` },
                              });
                              if (res.ok) {
                                await loadAllAdminData();
                                showToast(tr(language, 'Courier deleted', 'কুরিয়ার মুছে ফেলা হয়েছে'), 'success');
                              } else {
                                const d = await res.json().catch(() => ({}));
                                showToast(
                                  translateApiMessage(d.error, language) ||
                                    tr(language, 'Failed to delete courier', 'কুরিয়ার মুছে ফেলা যায়নি'),
                                  'error'
                                );
                              }
                            }}
                            className="text-red-700 hover:text-red-800"
                            aria-label={tr(language, 'Delete courier', 'কুরিয়ার মুছুন')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-zinc-600">
                        {translateCountry(c.supported_regions, language)} · {tr(language, 'Base', 'বেস')} {formatPrice(c.base_rate)}
                      </p>
                      {c.contact_phone && <p className="font-mono text-[11px] text-zinc-500">{c.contact_phone}</p>}
                      <p className="font-mono text-[11px] text-zinc-500 truncate">{c.tracking_url_template}</p>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await fetch('/api/admin/couriers', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                      body: JSON.stringify(newCourier),
                    });
                    const d = await res.json().catch(() => ({}));
                    if (res.ok) {
                      setNewCourier({
                        name: '',
                        contact_phone: '',
                        tracking_url_template: '',
                        supported_regions: 'Bangladesh',
                        base_rate: 2,
                      });
                      await loadAllAdminData();
                      showToast(tr(language, 'Courier added', 'নতুন কুরিয়ার সার্ভিস যোগ হয়েছে'), 'success');
                    } else {
                      showToast(
                        translateApiMessage(d.error, language) ||
                          tr(language, 'Failed to add courier', 'কুরিয়ার যোগ করা যায়নি'),
                        'error'
                      );
                    }
                  }}
                  className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-3 border-t border-zinc-200"
                >
                  <input type="text" required placeholder={tr(language, 'Courier Name', 'কুরিয়ারের নাম')} value={newCourier.name} onChange={(e) => setNewCourier({ ...newCourier, name: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="text" placeholder={tr(language, 'Contact Phone', 'যোগাযোগের নম্বর')} value={newCourier.contact_phone} onChange={(e) => setNewCourier({ ...newCourier, contact_phone: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="text" placeholder={tr(language, 'Regions', 'অঞ্চল/দেশ')} value={newCourier.supported_regions} onChange={(e) => setNewCourier({ ...newCourier, supported_regions: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="number" step="0.01" min="0" placeholder={tr(language, 'Base Rate USD', 'বেস রেট ($)')} value={newCourier.base_rate} onChange={(e) => setNewCourier({ ...newCourier, base_rate: Number(e.target.value) })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <input type="text" placeholder={tr(language, 'Tracking URL Template', 'ট্র্যাকিং লিংক টেমপ্লেট')} value={newCourier.tracking_url_template} onChange={(e) => setNewCourier({ ...newCourier, tracking_url_template: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-2 py-1.5 focus:border-[#11245C] focus:outline-none" />
                  <button type="submit" className="px-4 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold">
                    {tr(language, 'Add Courier', 'কুরিয়ার যোগ করুন')}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* 8. PAYMENTS */}
          {tab === 'payments' && (() => {
            const effectiveSettings =
              paymentData.settings.length > 0 ? paymentData.settings : storePaymentSettings;
            const visibleGateways = effectiveSettings.filter((gw) =>
              ['bkash', 'nagad', 'cod'].includes(gw.gateway)
            );
            const saveGatewaySettings = async (gw: PaymentSetting, rawNumber?: string) => {
              const isWallet = gw.gateway === 'bkash' || gw.gateway === 'nagad';
              const cleanNum = (rawNumber ?? gw.merchant_number ?? '').replace(/[\s-]+/g, '').trim();
              if (isWallet && !/^\+?\d{8,15}$/.test(cleanNum)) {
                showToast(
                  tr(
                    language,
                    'Please enter a valid payment number (8–15 digits, e.g. 01360054377)',
                    'সঠিক পেমেন্ট নম্বর লিখুন (যেমন: 01360054377)'
                  ),
                  'error'
                );
                return false;
              }
              const nextInstructions = isWallet
                ? (gw.instructions || '').replace(/\b01\d{9}\b/g, cleanNum)
                : gw.instructions;
              setSavingPayGw(gw.gateway);
              try {
                const res = await fetch(`/api/admin/payments/${gw.gateway}`, {
                  method: 'PUT',
                  credentials: 'include',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
                  },
                  body: JSON.stringify({
                    ...gw,
                    merchant_number: isWallet ? cleanNum : '',
                    instructions: nextInstructions,
                  }),
                });
                const d = await res.json().catch(() => ({}));
                if (res.ok) {
                  setPaymentData((prev) => {
                    const base = prev.settings.length > 0 ? prev.settings : storePaymentSettings;
                    return {
                      ...prev,
                      settings: base.map((s) =>
                        s.gateway === gw.gateway
                          ? {
                              ...s,
                              ...gw,
                              merchant_number: isWallet ? cleanNum : '',
                              instructions: nextInstructions,
                            }
                          : s
                      ),
                    };
                  });
                  setSavedPayGw(gw.gateway);
                  setTimeout(() => {
                    setSavedPayGw((cur) => (cur === gw.gateway ? null : cur));
                  }, 3000);
                  await Promise.all([loadAllAdminData(), refreshStore(true)]);
                  showToast(
                    isWallet
                      ? tr(
                          language,
                          `${translatePaymentGatewayName(gw.gateway, gw.display_name, language)} number updated to ${cleanNum}`,
                          `${translatePaymentGatewayName(gw.gateway, gw.display_name, language)} নম্বর আপডেট হয়েছে: ${cleanNum}`
                        )
                      : `${translatePaymentGatewayName(gw.gateway, gw.display_name, language)} ${tr(language, 'saved', 'সংরক্ষিত হয়েছে')}`,
                    'success'
                  );
                  return true;
                }
                showToast(
                  translateApiMessage(d.error, language) ||
                    tr(language, 'Failed to save payment gateway settings', 'পেমেন্ট গেটওয়ে সেটিং সংরক্ষণ করা যায়নি'),
                  'error'
                );
                return false;
              } finally {
                setSavingPayGw(null);
              }
            };

            return (
            <div className="space-y-6 text-xs">
              <div className="bg-white border border-zinc-200 p-5 sm:p-6 space-y-4">
                <div className="space-y-1">
                  <h2 className="font-display text-2xl font-semibold text-zinc-900">
                    {tr(language, 'Payment Gateways (bKash, Nagad, Cash on Delivery)', 'পেমেন্ট গেটওয়ে (বিকাশ, নগদ, ক্যাশ অন ডেলিভারি)')}
                  </h2>
                  <p className="text-xs text-zinc-600">
                    {tr(
                      language,
                      'Own products accept Bangladesh payments via bKash, Nagad, and Cash on Delivery only. Worldwide products are handled via Trusted Partner.',
                      'নিজস্ব পণ্যের জন্য শুধু বাংলাদেশে বিকাশ, নগদ ও ক্যাশ অন ডেলিভারি চালু থাকবে। সারা বিশ্বের জন্য Trusted Partner পণ্য ব্যবহৃত হবে।'
                    )}
                  </p>
                </div>

                {/* Quick Edit bKash & Nagad Send Money Numbers */}
                <div className="border border-[#11245C]/25 bg-[#F5F7FA] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#11245C]">
                        {tr(language, 'Edit Payment Numbers (bKash & Nagad)', 'পেমেন্ট নম্বর এডিট করুন (বিকাশ ও নগদ)')}
                      </h3>
                      <p className="text-[11px] text-zinc-600">
                        {tr(
                          language,
                          'Tap Edit to change your live Send Money number anytime.',
                          'যে কোনো সময় সেন্ড মানি নম্বর পরিবর্তন করতে "নম্বর এডিট" বাটনে চাপ দিন।'
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {visibleGateways
                      .filter((gw) => gw.gateway === 'bkash' || gw.gateway === 'nagad')
                      .map((gw) => {
                        const isEditing = quickEditPayGw === gw.gateway;
                        const isBusy = savingPayGw === gw.gateway;
                        const isSaved = savedPayGw === gw.gateway;
                        return (
                          <div key={`quick-${gw.gateway}`} className="bg-white border border-zinc-200 p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm text-zinc-900">
                                {translatePaymentGatewayName(gw.gateway, gw.display_name, language)}
                              </span>
                              {isSaved && (
                                <span className="text-[11px] font-semibold text-emerald-700">
                                  {tr(language, 'Saved', 'সেভ হয়েছে')}
                                </span>
                              )}
                            </div>

                            {isEditing ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const ok = await saveGatewaySettings(gw, quickEditPayNum);
                                  if (ok) setQuickEditPayGw(null);
                                }}
                                className="space-y-2"
                              >
                                <input
                                  type="tel"
                                  autoFocus
                                  inputMode="tel"
                                  value={quickEditPayNum}
                                  onChange={(e) => setQuickEditPayNum(e.target.value)}
                                  placeholder="01360054377"
                                  className="w-full border border-[#11245C] bg-white text-zinc-900 px-3 py-2 font-mono text-base font-semibold tracking-wider focus:outline-none"
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="submit"
                                    disabled={isBusy}
                                    className="flex-1 px-3 py-2 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white font-semibold transition-colors"
                                  >
                                    {isBusy
                                      ? tr(language, 'Saving...', 'সেভ হচ্ছে...')
                                      : tr(language, 'Save Number', 'নম্বর সেভ করুন')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setQuickEditPayGw(null)}
                                    className="px-3 py-2 border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 font-semibold transition-colors"
                                  >
                                    {tr(language, 'Cancel', 'বাতিল')}
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="flex items-center justify-between gap-3">
                                <span className="font-mono text-base font-bold tracking-wider text-zinc-900">
                                  {gw.merchant_number || '01360054377'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickEditPayGw(gw.gateway as 'bkash' | 'nagad');
                                    setQuickEditPayNum(gw.merchant_number || '');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors shrink-0"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{tr(language, 'Edit Number', 'নম্বর এডিট')}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {visibleGateways.map((gw) => (
                    <div key={gw.gateway} className="border border-zinc-200 bg-[#F5F7FA] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-zinc-900">
                          {translatePaymentGatewayName(gw.gateway, gw.display_name, language)}
                        </span>
                        <span className="font-mono text-[11px] text-emerald-700 font-semibold">
                          {gw.env_configured
                            ? tr(language, 'Server API Active', 'সার্ভার এপিআই সক্রিয়')
                            : gw.merchant_number
                            ? tr(language, `Active (${gw.merchant_number})`, `চালু (${gw.merchant_number})`)
                            : tr(language, 'Active', 'চালু')}
                        </span>
                      </div>
                      <div className="flex gap-4 text-zinc-700">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={gw.is_enabled}
                            onChange={(e) =>
                              setPaymentData((prev) => {
                                const base = prev.settings.length > 0 ? prev.settings : storePaymentSettings;
                                return {
                                  ...prev,
                                  settings: base.map((s) =>
                                    s.gateway === gw.gateway ? { ...s, is_enabled: e.target.checked } : s
                                  ),
                                };
                              })
                            }
                            className="accent-[#11245C]"
                          />
                          <span>{tr(language, 'Enabled', 'চালু')}</span>
                        </label>
                        {gw.gateway !== 'cod' && (
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={gw.sandbox_mode}
                              onChange={(e) =>
                                setPaymentData((prev) => {
                                  const base = prev.settings.length > 0 ? prev.settings : storePaymentSettings;
                                  return {
                                    ...prev,
                                    settings: base.map((s) =>
                                      s.gateway === gw.gateway ? { ...s, sandbox_mode: e.target.checked } : s
                                    ),
                                  };
                                })
                              }
                              className="accent-[#11245C]"
                            />
                            <span>{tr(language, 'Sandbox Mode', 'টেস্ট / স্যান্ডবক্স মোড')}</span>
                          </label>
                        )}
                      </div>
                      {gw.gateway !== 'cod' && (
                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-zinc-700">
                            {gw.gateway === 'bkash'
                              ? tr(language, 'bKash Number (Editable)', 'বিকাশ নম্বর (এডিট করুন)')
                              : tr(language, 'Nagad Number (Editable)', 'নগদ নম্বর (এডিট করুন)')}
                          </label>
                          <input
                            type="tel"
                            placeholder="01360054377"
                            value={gw.merchant_number}
                            onChange={(e) => {
                              const nextNum = e.target.value;
                              setPaymentData((prev) => {
                                const base = prev.settings.length > 0 ? prev.settings : storePaymentSettings;
                                return {
                                  ...prev,
                                  settings: base.map((s) =>
                                    s.gateway === gw.gateway ? { ...s, merchant_number: nextNum } : s
                                  ),
                                };
                              });
                            }}
                            className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-2.5 py-2 font-mono text-sm focus:border-[#11245C] focus:outline-none"
                          />
                        </div>
                      )}
                      <textarea
                        rows={2}
                        value={gw.instructions}
                        onChange={(e) =>
                          setPaymentData((prev) => {
                            const base = prev.settings.length > 0 ? prev.settings : storePaymentSettings;
                            return {
                              ...prev,
                              settings: base.map((s) =>
                                s.gateway === gw.gateway ? { ...s, instructions: e.target.value } : s
                              ),
                            };
                          })
                        }
                        className="w-full border border-zinc-300 bg-white text-zinc-900 px-2 py-1.5 focus:border-[#11245C] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingPayGw === gw.gateway}
                        onClick={() => void saveGatewaySettings(gw)}
                        className="px-4 py-1.5 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white font-semibold transition-colors"
                      >
                        {savingPayGw === gw.gateway
                          ? tr(language, 'Saving...', 'সংরক্ষণ হচ্ছে...')
                          : tr(language, 'Save Gateway Settings', 'গেটওয়ে সেটিং সংরক্ষণ করুন')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-zinc-200 p-6 space-y-3">
                <h3 className="text-sm font-semibold text-zinc-900">
                  {tr(language, 'Payment & Verification Records', 'পেমেন্ট ও যাচাইকরণ তালিকা')}
                </h3>
                <div className="overflow-x-auto border border-zinc-200">
                  <table className="w-full text-left">
                    <thead className="bg-[#F5F7FA] text-[#11245C] border-b border-zinc-200">
                      <tr>
                        <th className="px-3 py-2">{tr(language, 'Order', 'অর্ডার')}</th>
                        <th className="px-3 py-2">{tr(language, 'Gateway', 'মাধ্যম')}</th>
                        <th className="px-3 py-2">{tr(language, 'Transaction ID', 'ট্রানজেকশন আইডি')}</th>
                        <th className="px-3 py-2">{tr(language, 'Amount', 'পরিমাণ')}</th>
                        <th className="px-3 py-2">{tr(language, 'Status', 'অবস্থা')}</th>
                        <th className="px-3 py-2">{tr(language, 'AI TrxID Check', 'AI TrxID যাচাই')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {paymentData.records.map((r: any) => {
                        const canCheck = (r.gateway === 'bkash' || r.gateway === 'nagad') && Boolean(r.transaction_id);
                        const savedCheck = trxCheckResults[r.id];
                        return (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-mono text-zinc-900">{r.order_number}</td>
                          <td className="px-3 py-2 uppercase text-zinc-600">
                            {translatePaymentGatewayName(r.gateway, r.gateway, language)}
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-600">
                            {r.transaction_id || tr(language, 'COD', 'ক্যাশ অন ডেলিভারি')}
                          </td>
                          <td className="px-3 py-2 font-mono text-zinc-900">{formatPrice(r.amount)}</td>
                          <td className="px-3 py-2 uppercase font-semibold text-[#11245C]">{translatePaymentStatus(r.status, language)}</td>
                          <td className="px-3 py-2 space-y-1 min-w-[200px]">
                            {canCheck ? (
                              <>
                                <button
                                  type="button"
                                  disabled={trxCheckBusyId === r.id}
                                  onClick={async () => {
                                    setTrxCheckBusyId(r.id);
                                    try {
                                      const res = await fetch('/api/admin/payments/verify-trx', {
                                        method: 'POST',
                                        credentials: 'include',
                                        headers: {
                                          'Content-Type': 'application/json',
                                          'X-Requested-With': 'XMLHttpRequest',
                                          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
                                        },
                                        body: JSON.stringify({
                                          recordId: r.id,
                                          gateway: r.gateway,
                                          transactionId: r.transaction_id,
                                          amount: r.amount,
                                        }),
                                      });
                                      const d = await res.json().catch(() => ({}));
                                      if (!res.ok) {
                                        showToast(d.error || tr(language, 'AI check failed', 'AI যাচাই ব্যর্থ হয়েছে'), 'error');
                                        return;
                                      }
                                      setTrxCheckResults((prev) => ({
                                        ...prev,
                                        [r.id]: {
                                          verdict: d.verdict,
                                          note: language === 'bn' ? d.reasonBn : d.reasonEn,
                                        },
                                      }));
                                      void loadAllAdminData();
                                    } finally {
                                      setTrxCheckBusyId(null);
                                    }
                                  }}
                                  className="px-2.5 py-1 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white text-[11px] font-semibold"
                                >
                                  {trxCheckBusyId === r.id
                                    ? tr(language, 'Checking...', 'যাচাই হচ্ছে...')
                                    : tr(language, 'Check with AI', 'AI যাচাই করুন')}
                                </button>
                                {(savedCheck?.note || r.notes) && (
                                  <p
                                    className={`text-[11px] leading-snug ${
                                      savedCheck?.verdict === 'likely_valid' || String(r.notes || '').includes('ফরম্যাট সঠিক')
                                        ? 'text-emerald-700'
                                        : savedCheck?.verdict === 'invalid' || String(r.notes || '').includes('অবৈধ')
                                        ? 'text-red-700'
                                        : 'text-zinc-600'
                                    }`}
                                  >
                                    {savedCheck?.note || r.notes}
                                  </p>
                                )}
                              </>
                            ) : (
                              <span className="text-[11px] text-zinc-400">—</span>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            );
          })()}

          {/* 9. COUPONS */}
          {tab === 'coupons' && (
            <div className="bg-white border border-zinc-200 p-6 space-y-6 text-xs">
              <h2 className="font-display text-2xl font-semibold text-zinc-900">
                {tr(language, 'Coupons & Promotional Campaigns', 'কুপন কোড ও প্রোমোশনাল ক্যাম্পেইন')}
              </h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/admin/coupons', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                    body: JSON.stringify(newCoupon),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (res.ok) {
                    setNewCoupon({ code: '', discount_type: 'percentage', discount_value: 10, min_order_value: 0, max_uses: 100, expires_at: '', campaign_name: '' });
                    await loadAllAdminData();
                    showToast(tr(language, 'Coupon created', 'নতুন কুপন তৈরি হয়েছে'), 'success');
                  } else {
                    showToast(
                      translateApiMessage(d.error, language) ||
                        tr(language, 'Failed to create coupon', 'কুপন তৈরি করা যায়নি'),
                      'error'
                    );
                  }
                }}
                className="grid grid-cols-2 sm:grid-cols-4 gap-3"
              >
                <input type="text" required placeholder={tr(language, 'Code (e.g. NEXA10)', 'কুপন কোড (যেমন: ১০% ছাড়ের কোড)')} value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono uppercase focus:border-[#11245C] focus:outline-none" />
                <select value={newCoupon.discount_type} onChange={(e) => setNewCoupon({ ...newCoupon, discount_type: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none">
                  <option value="percentage" className="bg-white text-zinc-900">{tr(language, 'Percentage (%)', 'শতাংশ (%)')}</option>
                  <option value="fixed" className="bg-white text-zinc-900">{tr(language, 'Fixed Amount ($)', 'নির্দিষ্ট পরিমাণ ($)')}</option>
                </select>
                <input type="number" required placeholder={tr(language, 'Value', 'ছাড়ের মান')} value={newCoupon.discount_value} onChange={(e) => setNewCoupon({ ...newCoupon, discount_value: Number(e.target.value) })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none" />
                <input type="number" placeholder={tr(language, 'Min Order ($)', 'সর্বনিম্ন অর্ডার ($)')} value={newCoupon.min_order_value} onChange={(e) => setNewCoupon({ ...newCoupon, min_order_value: Number(e.target.value) })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none" />
                <input type="number" placeholder={tr(language, 'Max Uses', 'সর্বোচ্চ ব্যবহার')} value={newCoupon.max_uses} onChange={(e) => setNewCoupon({ ...newCoupon, max_uses: Number(e.target.value) })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none" />
                <input type="date" value={newCoupon.expires_at} onChange={(e) => setNewCoupon({ ...newCoupon, expires_at: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                <input type="text" placeholder={tr(language, 'Campaign Name', 'ক্যাম্পেইনের নাম')} value={newCoupon.campaign_name} onChange={(e) => setNewCoupon({ ...newCoupon, campaign_name: e.target.value })} className="border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                <button type="submit" className="bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold px-4 py-2 transition-colors">
                  {tr(language, 'Create Coupon', 'কুপন তৈরি করুন')}
                </button>
              </form>

              <div className="space-y-2">
                {coupons.map((cp) => (
                  <div key={cp.id} className="border border-zinc-200 bg-[#F5F7FA] p-3 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold text-sm text-[#11245C]">{cp.code}</span>
                      <span className="ml-3 text-zinc-600">
                        {cp.discount_type === 'percentage'
                          ? `${cp.discount_value}% ${tr(language, 'off', 'ছাড়')}`
                          : `$${cp.discount_value} ${tr(language, 'off', 'ছাড়')}`}{' '}
                        · {tr(language, 'Min', 'ন্যূনতম')} ${cp.min_order_value} · {tr(language, 'Used', 'ব্যবহৃত')} {cp.used_count}/{cp.max_uses}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch(`/api/admin/coupons/${cp.id}`, {
                          method: 'DELETE',
                          headers: { Authorization: `Bearer ${adminToken}` },
                        });
                        if (res.ok) {
                          await loadAllAdminData();
                          showToast(tr(language, 'Coupon deleted', 'কুপন মুছে ফেলা হয়েছে'), 'success');
                        } else {
                          const d = await res.json().catch(() => ({}));
                          showToast(
                            translateApiMessage(d.error, language) ||
                              tr(language, 'Failed to delete coupon', 'কুপন মুছে ফেলা যায়নি'),
                            'error'
                          );
                        }
                      }}
                      className="text-red-700 hover:text-red-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 10. REVIEWS */}
          {tab === 'reviews' && (
            <div className="bg-white border border-zinc-200 p-6 space-y-4 text-xs">
              <h2 className="font-display text-2xl font-semibold text-zinc-900">
                {tr(language, 'Reviews & Customer Questions', 'রিভিউ ও ক্রেতাদের প্রশ্ন')} ({reviews.length})
              </h2>
              {reviews.length === 0 ? (
                <p className="text-zinc-500">
                  {tr(language, 'No customer reviews or questions submitted yet.', 'এখনো কোনো ক্রেতার রিভিউ বা প্রশ্ন জমা পড়েনি।')}
                </p>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="border border-zinc-200 bg-[#F5F7FA] p-4 space-y-2">
                    <div className="flex justify-between">
                      <span className="font-semibold text-zinc-900">{r.author_name} — {r.product_name}</span>
                      <span className="uppercase font-mono text-[#11245C]">
                        {r.status === 'approved'
                          ? tr(language, 'Approved', 'অনুমোদিত')
                          : r.status === 'rejected'
                          ? tr(language, 'Rejected', 'বাতিল')
                          : tr(language, 'Pending', 'অপেক্ষমাণ')}
                      </span>
                    </div>
                    <p className="text-zinc-700">{r.comment || r.question}</p>
                    <div className="flex flex-wrap gap-2 items-center">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch(`/api/admin/reviews/${r.id}`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                            body: JSON.stringify({ status: 'approved' }),
                          });
                          if (res.ok) {
                            await Promise.all([loadAllAdminData(), refreshStore(true)]);
                            showToast(tr(language, 'Review approved', 'রিভিউ অনুমোদিত হয়েছে'), 'success');
                          } else {
                            showToast(tr(language, 'Failed to approve review', 'রিভিউ অনুমোদন করা যায়নি'), 'error');
                          }
                        }}
                        className="px-3 py-1 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold"
                      >
                        {tr(language, 'Approve', 'অনুমোদন করুন')}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch(`/api/admin/reviews/${r.id}`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                            body: JSON.stringify({ status: 'rejected' }),
                          });
                          if (res.ok) {
                            await Promise.all([loadAllAdminData(), refreshStore(true)]);
                            showToast(tr(language, 'Review rejected', 'রিভিউ বাতিল করা হয়েছে'), 'info');
                          } else {
                            showToast(tr(language, 'Failed to reject review', 'রিভিউ বাতিল করা যায়নি'), 'error');
                          }
                        }}
                        className="px-3 py-1 border border-zinc-300 text-zinc-600 hover:border-red-500 hover:text-red-800"
                      >
                        {tr(language, 'Reject', 'বাতিল করুন')}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 11. OFFICIAL SOCIAL MEDIA & TELEGRAM LINKS */}
          {tab === 'social' && siteForm && (
            <div className="space-y-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const { telegram_configured: _ignored, ...cleanSettings } = siteForm;
                  const res = await fetch('/api/admin/settings', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                    body: JSON.stringify(cleanSettings),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (res.ok) {
                    if (d && typeof d.brand_name === 'string') setSiteForm(d);
                    await refreshStore(true);
                    showToast(tr(language, 'Official social media & Telegram links saved', 'সোশ্যাল মিডিয়া ও টেলিগ্রাম লিংক সংরক্ষিত হয়েছে'), 'success');
                  } else {
                    showToast(
                      translateApiMessage(d.error, language) ||
                        tr(language, 'Failed to save social links', 'সোশ্যাল মিডিয়া লিংক সংরক্ষণ করা যায়নি'),
                      'error'
                    );
                  }
                }}
                className="bg-white border border-zinc-200 p-6 space-y-6"
              >
                <div>
                  <h2 className="font-display text-2xl font-semibold text-zinc-900">
                    {tr(language, 'Official Social Media & Telegram Links', 'অফিশিয়াল সোশ্যাল মিডিয়া ও টেলিগ্রাম লিংক')}
                  </h2>
                  <p className="text-zinc-600 mt-1">
                    <BrandWordmark
                      text={tr(
                        language,
                        'Update all five official SHOPNEXA MERIDIAN STORE social and customer support URLs shown in the website footer, homepage, and floating support widget.',
                        'ওয়েবসাইটের ফুটার, হোমপেজ ও ফ্লোটিং সাপোর্ট বাটনে প্রদর্শিত SHOPNEXA MERIDIAN STORE-এর ৫টি অফিশিয়াল সোশ্যাল ও টেলিগ্রাম লিংক এখান থেকে আপডেট করুন।'
                      )}
                    />
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">
                      {tr(language, '1. Facebook Page URL', '১. ফেসবুক পেজ লিংক')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={siteForm.facebook_url}
                        onChange={(e) => setSiteForm({ ...siteForm, facebook_url: e.target.value })}
                        placeholder="https://facebook.com/..."
                        className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                      {siteForm.facebook_url && (
                        <a
                          href={siteForm.facebook_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 font-semibold"
                        >
                          {tr(language, 'Test', 'পরীক্ষা')}
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">
                      {tr(language, '2. YouTube Channel URL', '২. ইউটিউব চ্যানেল লিংক')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={siteForm.youtube_url}
                        onChange={(e) => setSiteForm({ ...siteForm, youtube_url: e.target.value })}
                        placeholder="https://youtube.com/..."
                        className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                      {siteForm.youtube_url && (
                        <a
                          href={siteForm.youtube_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 font-semibold"
                        >
                          {tr(language, 'Test', 'পরীক্ষা')}
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">
                      {tr(language, '3. Telegram Channel URL', '৩. টেলিগ্রাম চ্যানেল লিংক')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={siteForm.telegram_channel_url}
                        onChange={(e) => setSiteForm({ ...siteForm, telegram_channel_url: e.target.value })}
                        placeholder="https://t.me/..."
                        className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                      {siteForm.telegram_channel_url && (
                        <a
                          href={siteForm.telegram_channel_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 font-semibold"
                        >
                          {tr(language, 'Test', 'পরীক্ষা')}
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">
                      {tr(language, '4. Instagram Profile URL', '৪. ইনস্টাগ্রাম প্রোফাইল লিংক')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={siteForm.instagram_url}
                        onChange={(e) => setSiteForm({ ...siteForm, instagram_url: e.target.value })}
                        placeholder="https://instagram.com/..."
                        className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                      {siteForm.instagram_url && (
                        <a
                          href={siteForm.instagram_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 font-semibold"
                        >
                          {tr(language, 'Test', 'পরীক্ষা')}
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">
                      {tr(language, '5. Telegram Customer Support URL', '৫. টেলিগ্রাম কাস্টমার সাপোর্ট লিংক')}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={siteForm.telegram_support_url}
                        onChange={(e) => setSiteForm({ ...siteForm, telegram_support_url: e.target.value })}
                        placeholder="https://t.me/..."
                        className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                      {siteForm.telegram_support_url && (
                        <a
                          href={siteForm.telegram_support_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 font-semibold"
                        >
                          {tr(language, 'Test', 'পরীক্ষা')}
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">
                      {tr(language, 'Telegram Support Handle', 'টেলিগ্রাম সাপোর্ট হ্যান্ডেল')}
                    </label>
                    <input
                      type="text"
                      value={siteForm.telegram_support_username}
                      onChange={(e) => setSiteForm({ ...siteForm, telegram_support_username: e.target.value })}
                      className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">
                    {tr(language, 'Floating Telegram Support Instructions', 'ফ্লোটিং টেলিগ্রাম সাপোর্ট নির্দেশনা')}
                  </label>
                  <textarea
                    rows={2}
                    value={siteForm.telegram_support_instructions}
                    onChange={(e) => setSiteForm({ ...siteForm, telegram_support_instructions: e.target.value })}
                    className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                  />
                </div>

                <div className="border-t border-zinc-200 pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-900">
                      {tr(language, 'Telegram Bot Server Alerts', 'টেলিগ্রাম বট সার্ভার সতর্কতা')}
                    </h3>
                    <span className="font-mono text-emerald-700 font-semibold">
                      {settings?.telegram_configured
                        ? tr(language, 'Bot Alerts Active', 'বট সতর্কতা সক্রিয়')
                        : tr(language, 'Telegram Channel & Support Active', 'টেলিগ্রাম চ্যানেল ও সাপোর্ট সক্রিয়')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-4 text-zinc-700">
                    {(
                      [
                        ['new_order', tr(language, 'New Order Alerts', 'নতুন অর্ডার সতর্কতা')],
                        ['new_customer', tr(language, 'New Customer Alerts', 'নতুন ক্রেতা সতর্কতা')],
                        ['payment', tr(language, 'Payment Notifications', 'পেমেন্ট বিজ্ঞপ্তি')],
                        ['low_stock', tr(language, 'Low Stock Alerts', 'কম স্টক সতর্কতা')],
                        ['order_status', tr(language, 'Order Status Updates', 'অর্ডার অবস্থা আপডেট')],
                        ['support', tr(language, 'Support Alerts', 'সাপোর্ট সতর্কতা')],
                      ] as const
                    ).map(([k, label]) => (
                      <label key={k} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={siteForm.telegram_alerts[k]}
                          onChange={(e) =>
                            setSiteForm({
                              ...siteForm,
                              telegram_alerts: { ...siteForm.telegram_alerts, [k]: e.target.checked },
                            })
                          }
                          className="accent-[#11245C]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-[11px] text-zinc-600 bg-blue-50/70 border border-blue-200 px-3 py-2">
                    {tr(
                      language,
                      'To receive instant bKash/Nagad Send Money TrxID & AI check alerts on your phone (outside the website), add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Render Environment.',
                      'কেউ বিকাশ/নগদ সেন্ড মানি TrxID দিলে সাথে সাথে ওয়েবসাইটের বাইরে আপনার মোবাইলে নোটিফিকেশন ও AI চেক রিপোর্ট পেতে Render Environment-এ TELEGRAM_BOT_TOKEN ও TELEGRAM_CHAT_ID যোগ করুন।'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/admin/telegram/test', {
                        method: 'POST',
                        credentials: 'include',
                        headers: {
                          'X-Requested-With': 'XMLHttpRequest',
                          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
                        },
                      });
                      const d = await res.json();
                      showToast(
                        res.ok && d.sent
                          ? tr(language, 'Test alert sent to Telegram', 'টেলিগ্রামে টেস্ট সতর্কতা পাঠানো হয়েছে')
                          : translateApiMessage(d.error, language) ||
                              tr(language, 'Telegram not configured', 'টেলিগ্রাম বট সেট করা নেই'),
                        res.ok ? 'success' : 'error'
                      );
                    }}
                    className="px-3 py-1.5 border border-zinc-300 text-zinc-600 hover:border-[#11245C] hover:text-zinc-900 inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{tr(language, 'Send Test Telegram Alert', 'টেস্ট টেলিগ্রাম সতর্কতা পাঠান')}</span>
                  </button>
                </div>

                <button type="submit" className="px-6 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold">
                  {tr(language, 'Save Social & Telegram Links', 'সোশ্যাল ও টেলিগ্রাম লিংক সংরক্ষণ করুন')}
                </button>
              </form>
            </div>
          )}

          {/* 12. WEBSITE, CREDENTIALS & BACKUP SETTINGS */}
          {tab === 'settings' && siteForm && (
            <div className="space-y-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const { telegram_configured: _ignored, ...cleanSettings } = siteForm;
                  const res = await fetch('/api/admin/settings', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                    body: JSON.stringify(cleanSettings),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (res.ok) {
                    if (d && typeof d.brand_name === 'string') setSiteForm(d);
                    await refreshStore(true);
                    showToast(tr(language, 'Website & location settings saved', 'ওয়েবসাইট ও ঠিকানার তথ্য সংরক্ষিত হয়েছে'), 'success');
                  } else {
                    showToast(
                      translateApiMessage(d.error, language) ||
                        tr(language, 'Failed to save website settings', 'ওয়েবসাইট সেটিংস সংরক্ষণ করা যায়নি'),
                      'error'
                    );
                  }
                }}
                className="bg-white border border-zinc-200 p-6 space-y-6"
              >
                <h2 className="font-display text-2xl font-semibold text-zinc-900">
                  {tr(language, 'Website & Business Location Settings', 'ওয়েবসাইট ও ব্যবসার ঠিকানা সেটিংস')}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Brand Name', 'ব্র্যান্ডের নাম')}</label>
                    <input type="text" value={siteForm.brand_name} onChange={(e) => setSiteForm({ ...siteForm, brand_name: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Main Headline / Tagline', 'মূল শিরোনাম / ট্যাগলাইন')}</label>
                    <input type="text" value={siteForm.tagline} onChange={(e) => setSiteForm({ ...siteForm, tagline: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Logo Slogan', 'লোগো স্লোগান')}</label>
                    <input type="text" value={siteForm.logo_slogan || 'SHOP • DISCOVER • ENJOY'} onChange={(e) => setSiteForm({ ...siteForm, logo_slogan: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Custom Header Logo URL (Optional)', 'কাস্টম লোগো লিংক (ঐচ্ছিক)')}</label>
                    <input type="text" value={siteForm.logo_url || ''} onChange={(e) => setSiteForm({ ...siteForm, logo_url: e.target.value })} placeholder={tr(language, 'Leave blank to use default app icon', 'খালি রাখলে ডিফল্ট শপিং লোগো দেখাবে')} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Hero Title', 'হিরো ব্যানার শিরোনাম')}</label>
                    <input type="text" value={siteForm.hero_title} onChange={(e) => setSiteForm({ ...siteForm, hero_title: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Hero Button Text', 'হিরো বাটনের লেখা')}</label>
                    <input type="text" value={siteForm.hero_cta_text || ''} onChange={(e) => setSiteForm({ ...siteForm, hero_cta_text: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Hero Subtitle', 'হিরো উপ-শিরোনাম')}</label>
                    <textarea rows={2} value={siteForm.hero_subtitle || ''} onChange={(e) => setSiteForm({ ...siteForm, hero_subtitle: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Custom Hero Banner Image URL (Optional)', 'হিরো ব্যানার ছবির লিংক (ঐচ্ছিক)')}</label>
                    <input type="text" value={siteForm.hero_image || ''} onChange={(e) => setSiteForm({ ...siteForm, hero_image: e.target.value })} placeholder={tr(language, 'Permanent ordering-to-delivery story video is active on homepage', 'মূল পেজে স্থায়ী অর্ডার ও ডেলিভারি ভিডিও চালু আছে')} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-medium text-zinc-600">{tr(language, 'Promo Banner Text', 'প্রোমো ব্যানার লেখা')}</label>
                      <label className="flex items-center gap-1.5 text-zinc-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(siteForm.promo_banner_enabled)}
                          onChange={(e) => setSiteForm({ ...siteForm, promo_banner_enabled: e.target.checked })}
                          className="accent-[#11245C]"
                        />
                        <span>{tr(language, 'Show Banner', 'ব্যানার দেখান')}</span>
                      </label>
                    </div>
                    <input type="text" value={siteForm.promo_banner_text} onChange={(e) => setSiteForm({ ...siteForm, promo_banner_text: e.target.value })} placeholder={tr(language, 'e.g. Free delivery on orders over $100', 'যেমন: নির্দিষ্ট অর্ডারে ফ্রি ডেলিভারি চলছে')} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Contact Email', 'যোগাযোগের ইমেইল')}</label>
                    <input type="email" value={siteForm.contact_email} onChange={(e) => setSiteForm({ ...siteForm, contact_email: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'Business Location / Address', 'ব্যবসার ঠিকানা')}</label>
                    <input type="text" value={siteForm.business_address} onChange={(e) => setSiteForm({ ...siteForm, business_address: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">
                      {tr(language, 'Customer App Download Visibility', 'ক্রেতাদের জন্য অ্যাপ ডাউনলোড প্রদর্শন')}
                    </label>
                    <select
                      value={siteForm.customer_download_buyers_only === false ? 'public' : 'buyers_only'}
                      onChange={(e) =>
                        setSiteForm({
                          ...siteForm,
                          customer_download_buyers_only: e.target.value !== 'public',
                        })
                      }
                      className="w-full border border-zinc-300 px-3 py-2 bg-[#F5F7FA] text-zinc-900 focus:border-[#11245C] focus:outline-none"
                    >
                      <option value="buyers_only" className="bg-white text-zinc-900">
                        {tr(language, 'Buyers Only (Visible only after product purchase)', 'শুধু ক্রেতাদের জন্য (পণ্য কেনার পর দেখা যাবে)')}
                      </option>
                      <option value="public" className="bg-white text-zinc-900">
                        {tr(language, 'Public (Visible to all storefront visitors)', 'সবার জন্য উন্মুক্ত (সকল ভিজিটর দেখতে পারবে)')}
                      </option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-zinc-600 mb-1">
                      {tr(language, 'Android .APK Installer (Direct Download & Install)', 'অ্যান্ড্রয়েড .APK ইনস্টলার ফাইল (ডাউনলোড করে ইনস্টল)')}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={siteForm.android_apk_url || ''}
                        onChange={(e) => setSiteForm({ ...siteForm, android_apk_url: e.target.value })}
                        placeholder={tr(
                          language,
                          'https://... or upload your signed .apk file directly using the button →',
                          'ডানপাশের বাটন দিয়ে সরাসরি .apk ফাইল আপলোড করুন অথবা লিংক দিন'
                        )}
                        className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 font-mono focus:border-[#11245C] focus:outline-none"
                      />
                      <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {apkUploading
                            ? tr(language, 'Uploading .APK...', 'আপলোড হচ্ছে...')
                            : tr(language, 'Upload .APK File', '.APK ফাইল আপলোড')}
                        </span>
                        <input
                          type="file"
                          accept=".apk,application/vnd.android.package-archive"
                          disabled={apkUploading}
                          onChange={(e) => void handleUploadApkFile(e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'SEO Page Title', 'এসইও শিরোনাম')}</label>
                    <input type="text" value={siteForm.seo_title || ''} onChange={(e) => setSiteForm({ ...siteForm, seo_title: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'SEO Keywords', 'এসইও কীওয়ার্ডসমূহ')}</label>
                    <input type="text" value={siteForm.seo_keywords || ''} onChange={(e) => setSiteForm({ ...siteForm, seo_keywords: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-zinc-600 mb-1">{tr(language, 'SEO Meta Description', 'এসইও বিবরণ')}</label>
                    <textarea rows={2} value={siteForm.seo_description || ''} onChange={(e) => setSiteForm({ ...siteForm, seo_description: e.target.value })} className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none" />
                  </div>
                </div>

                <details className="border border-zinc-200 bg-[#F5F7FA] p-4 space-y-3">
                  <summary className="cursor-pointer font-semibold text-[#11245C] select-none">
                    {tr(language, 'Store Policies, About Story & Disclosures (Click to Edit)', 'স্টোর নীতিমালা, পরিচিতি ও শর্তাবলি (সম্পাদনা করতে ক্লিক করুন)')}
                  </summary>
                  <div className="grid grid-cols-1 gap-3 pt-2">
                    {(
                      [
                        ['about_story', tr(language, 'About Store Story', 'আমাদের সম্পর্কে')],
                        ['shipping_policy', tr(language, 'Shipping Policy', 'ডেলিভারি নীতিমালা')],
                        ['return_policy', tr(language, 'Return Policy', 'রিটার্ন নীতিমালা')],
                        ['refund_policy', tr(language, 'Refund Policy', 'রিফান্ড নীতিমালা')],
                        ['privacy_policy', tr(language, 'Privacy Policy', 'গোপনীয়তা নীতিমালা')],
                        ['terms_conditions', tr(language, 'Terms & Conditions', 'শর্তাবলি')],
                        ['affiliate_disclosure', tr(language, 'Trusted Partner Disclosure', 'বিশ্বস্ত পার্টনার ডিসক্লোজার')],
                      ] as const
                    ).map(([fieldKey, labelText]) => (
                      <div key={fieldKey}>
                        <label className="block font-medium text-zinc-600 mb-1">{labelText}</label>
                        <textarea
                          rows={2}
                          value={siteForm[fieldKey] || ''}
                          onChange={(e) => setSiteForm({ ...siteForm, [fieldKey]: e.target.value })}
                          className="w-full border border-zinc-300 bg-white text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                </details>

                <button type="submit" className="px-6 py-2.5 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors">
                  {tr(language, 'Save Website Settings', 'ওয়েবসাইট সেটিংস সংরক্ষণ করুন')}
                </button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setCredBusy(true);
                  try {
                    const res = await fetch('/api/admin/auth/credentials', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                      body: JSON.stringify(credForm),
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      showToast(
                        translateApiMessage(d.error, language) ||
                          tr(language, 'Failed to update admin credentials', 'অ্যাডমিন তথ্য আপডেট করা যায়নি'),
                        'error'
                      );
                    } else {
                      setCredForm({ currentPasscode: '', newUsername: '', newPasscode: '', newGmail: '' });
                      showToast(tr(language, 'Administrator credentials updated', 'অ্যাডমিন তথ্য সফলভাবে আপডেট হয়েছে'), 'success');
                    }
                  } finally {
                    setCredBusy(false);
                  }
                }}
                className="bg-white border border-zinc-200 p-6 space-y-4"
              >
                <h3 className="text-sm font-semibold text-zinc-900">
                  {tr(language, 'Administrator Credentials & Hidden Verification Gmail', 'অ্যাডমিন লগইন তথ্য ও গোপন যাচাইকরণ জিমেইল')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">
                      {tr(language, 'Current Password *', 'বর্তমান পাসওয়ার্ড *')}
                    </label>
                    <input
                      type="password"
                      required
                      value={credForm.currentPasscode}
                      onChange={(e) => setCredForm({ ...credForm, currentPasscode: e.target.value })}
                      className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">
                      {tr(language, 'New Admin Name (Optional)', 'নতুন অ্যাডমিন নাম (ঐচ্ছিক)')}
                    </label>
                    <input
                      type="text"
                      value={credForm.newUsername}
                      onChange={(e) => setCredForm({ ...credForm, newUsername: e.target.value })}
                      placeholder={tr(language, 'Leave blank to keep current', 'অপরিবর্তিত রাখতে খালি রাখুন')}
                      className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">
                      {tr(language, 'New Password (Optional, min 6)', 'নতুন পাসওয়ার্ড (ঐচ্ছিক, কমপক্ষে ৬ অক্ষর)')}
                    </label>
                    <input
                      type="password"
                      minLength={6}
                      value={credForm.newPasscode}
                      onChange={(e) => setCredForm({ ...credForm, newPasscode: e.target.value })}
                      placeholder={tr(language, 'Leave blank to keep current', 'অপরিবর্তিত রাখতে খালি রাখুন')}
                      className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-zinc-600 mb-1">
                      {tr(language, 'New Verification Gmail (Hidden)', 'নতুন যাচাইকরণ জিমেইল (গোপন)')}
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      value={credForm.newGmail}
                      onChange={(e) => setCredForm({ ...credForm, newGmail: e.target.value })}
                      placeholder={tr(language, 'Leave blank to keep hidden Gmail', 'বর্তমান গোপন জিমেইল রাখতে খালি রাখুন')}
                      className="w-full border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                    />
                  </div>
                </div>
                <button type="submit" disabled={credBusy} className="px-5 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold transition-colors">
                  {credBusy ? tr(language, 'Updating...', 'আপডেট হচ্ছে...') : tr(language, 'Update Admin Credentials', 'অ্যাডমিন তথ্য আপডেট করুন')}
                </button>
              </form>

              {/* Admin Login Verification Mode & Brevo Gmail OTP Management */}
              <div className="bg-white border border-[#11245C]/25 p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-[#11245C]">
                      <ShieldCheck className="w-5 h-5" />
                      <h3 className="text-sm font-semibold text-zinc-900">
                        {tr(
                          language,
                          'Admin Login Verification Mode & Brevo OTP Security',
                          'অ্যাডমিন লগইন পদ্ধতি ও ব্রেভো ওটিপি নিরাপত্তা'
                        )}
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-500 mt-1">
                      {tr(
                        language,
                        'Choose how Admin Login verifies you: 3-step Password + Registered Gmail (instant, no email delay), 4-step Custom Secret Passcode, or 4-step Brevo 6-digit Gmail OTP.',
                        'আপনার অ্যাডমিন লগইন পদ্ধতি বেছে নিন: পাসওয়ার্ড + জিমেইলে সরাসরি লগইন (৩ ধাপ, কোনো ইমেইল কোড ছাড়াই), কাস্টম সিক্রেট পাসকোড (৪ ধাপ), অথবা ব্রেভো ৬-ডিজিট জিমেইল ওটিপি (৪ ধাপ)।'
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-mono px-2.5 py-1 border border-[#11245C]/40 bg-[#11245C]/5 text-[#11245C]">
                      {securitySummary?.loginMode === 'brevo_otp'
                        ? tr(language, 'Mode: 4-Step Brevo OTP', 'পদ্ধতি: ৪-ধাপ ব্রেভো ওটিপি')
                        : securitySummary?.loginMode === 'secret_code'
                        ? tr(language, 'Mode: 4-Step Secret Pin', 'পদ্ধতি: ৪-ধাপ সিক্রেট পিন')
                        : tr(language, 'Mode: 3-Step Password + Gmail', 'পদ্ধতি: ৩-ধাপ পাসওয়ার্ড + জিমেইল')}
                    </span>
                    <span
                      className={`text-[11px] font-mono px-2.5 py-1 border ${
                        securitySummary?.emailConfig?.configured
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                          : 'border-amber-300 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {securitySummary?.emailConfig?.configured
                        ? tr(
                            language,
                            `OTP Active (${securitySummary.emailConfig.provider.toUpperCase()} · ${securitySummary.emailConfig.maskedUser})`,
                            `ওটিপি সক্রিয় (${securitySummary.emailConfig.maskedUser})`
                          )
                        : tr(language, 'Brevo Not Configured', 'ব্রেভো সেট করা হয়নি')}
                    </span>
                    <span className="text-[11px] font-mono px-2.5 py-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-600">
                      {tr(language, 'Unused Recovery Codes:', 'অব্যবহৃত রিকভারি কোড:')}{' '}
                      <strong className="text-[#11245C]">{securitySummary?.unusedRecoveryCodesCount ?? 0}</strong>
                    </span>
                  </div>
                </div>

                {/* Switch Login Verification Mode */}
                <form onSubmit={handleSaveVerificationMode} className="border border-zinc-200 bg-[#F5F7FA] p-4 space-y-3" autoComplete="off">
                  <p className="text-xs font-semibold text-zinc-700">
                    {tr(language, 'Select Active Admin Login Mode', 'অ্যাডমিন লগইন পদ্ধতি নির্বাচন করুন')}
                  </p>
                  <div className="grid sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-zinc-600 font-medium mb-1">
                        {tr(language, 'Login Verification Mode *', 'লগইন পদ্ধতি *')}
                      </label>
                      <select
                        value={modeForm.loginMode}
                        onChange={(e) =>
                          setModeForm({
                            ...modeForm,
                            loginMode: e.target.value as 'password_gmail' | 'brevo_otp' | 'secret_code',
                          })
                        }
                        className="w-full border border-zinc-300 bg-white text-zinc-900 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                      >
                        <option value="password_gmail" className="bg-white text-zinc-900">
                          {tr(language, 'Password + Registered Gmail (3 Steps, No Email OTP)', 'পাসওয়ার্ড + জিমেইল (৩ ধাপ, ইমেইল কোড ছাড়া)')}
                        </option>
                        <option value="secret_code" className="bg-white text-zinc-900">
                          {tr(language, '4-Step Custom Secret Passcode', '৪ ধাপ কাস্টম সিক্রেট পাসকোড')}
                        </option>
                        <option value="brevo_otp" className="bg-white text-zinc-900">
                          {tr(language, '4-Step Brevo 6-Digit Gmail OTP', '৪ ধাপ ব্রেভো ৬-ডিজিট জিমেইল ওটিপি')}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-zinc-600 font-medium mb-1">
                        {tr(language, 'Step 4 Secret Passcode (if Secret Mode)', 'ধাপ ৪ সিক্রেট পাসকোড (প্রয়োজনে)')}
                      </label>
                      <input
                        type="password"
                        value={modeForm.secretCode}
                        onChange={(e) => setModeForm({ ...modeForm, secretCode: e.target.value })}
                        placeholder={
                          securitySummary?.hasSecretCode
                            ? tr(language, 'Leave blank to keep saved passcode', 'আগের কোড রাখতে খালি রাখুন')
                            : tr(language, 'Min 4 chars (required for Secret Mode)', 'কমপক্ষে ৪ অক্ষর লিখুন')
                        }
                        className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-600 font-medium mb-1">
                        {tr(language, 'Confirm Current Admin Password *', 'বর্তমান অ্যাডমিন পাসওয়ার্ড *')}
                      </label>
                      <input
                        type="password"
                        required
                        value={modeForm.currentPasscode}
                        onChange={(e) => setModeForm({ ...modeForm, currentPasscode: e.target.value })}
                        placeholder={tr(language, 'Required to update mode', 'আপডেট করতে পাসওয়ার্ড দিন')}
                        className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={modeSaving}
                      className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                    >
                      {modeSaving
                        ? tr(language, 'Saving Mode...', 'সংরক্ষণ হচ্ছে...')
                        : tr(language, 'Save Login Mode', 'লগইন পদ্ধতি সেভ করুন')}
                    </button>
                  </div>
                </form>

                {/* Configure Brevo HTTPS API */}
                <form onSubmit={handleSaveBrevoConfig} className="border border-zinc-200 bg-[#F5F7FA] p-4 space-y-3" autoComplete="off">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-zinc-700">
                      {tr(language, 'Configure Brevo API Key & Verified Sender Gmail', 'ব্রেভো এপিআই কী এবং যাচাইকৃত প্রেরক জিমেইল সেট করুন')}
                    </p>
                    {securitySummary?.emailConfig?.source === 'env' && securitySummary?.emailConfig?.provider === 'brevo' && (
                      <span className="text-[11px] text-[#11245C]">
                        {tr(language, 'Currently active via Server Env (BREVO_API_KEY)', 'সার্ভার এনভায়রনমেন্ট থেকে চালু আছে')}
                      </span>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-zinc-600 font-medium mb-1">
                        {tr(language, 'Brevo Verified Sender Gmail *', 'ব্রেভো যাচাইকৃত প্রেরক জিমেইল *')}
                      </label>
                      <input
                        type="email"
                        required
                        value={brevoForm.brevoFrom}
                        onChange={(e) => setBrevoForm({ ...brevoForm, brevoFrom: e.target.value })}
                        placeholder={tr(language, 'e.g. shopnexamarketplace@gmail.com', 'যেমন: shopnexamarketplace@gmail.com')}
                        className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-600 font-medium mb-1">
                        {tr(language, 'Brevo API Key (xkeysib-...) *', 'ব্রেভো এপিআই কী *')}
                      </label>
                      <input
                        type="password"
                        value={brevoForm.brevoApiKey}
                        onChange={(e) => setBrevoForm({ ...brevoForm, brevoApiKey: e.target.value })}
                        placeholder={tr(language, 'xkeysib-xxxxxxxxxxxx', 'ব্রেভো এপিআই কী লিখুন')}
                        className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-600 font-medium mb-1">
                        {tr(language, 'Confirm Current Admin Password *', 'বর্তমান অ্যাডমিন পাসওয়ার্ড *')}
                      </label>
                      <input
                        type="password"
                        required
                        value={brevoForm.currentPasscode}
                        onChange={(e) => setBrevoForm({ ...brevoForm, currentPasscode: e.target.value })}
                        placeholder={tr(language, 'Required to save', 'সেভ করতে পাসওয়ার্ড দিন')}
                        className="w-full border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 focus:border-[#11245C] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <p className="text-[11px] text-zinc-500">
                      {tr(
                        language,
                        'Brevo Dashboard → SMTP & API → API Keys (Generate API Key) + Senders, Domains & IPs → Verify Sender Gmail.',
                        'ব্রেভো ড্যাশবোর্ডের ইমেইল ও এপিআই অংশ থেকে এপিআই কী নিন এবং সেন্ডারস অংশ থেকে আপনার জিমেইল ভেরিফাই করুন।'
                      )}
                    </p>
                    <button
                      type="submit"
                      disabled={brevoSaving}
                      className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                    >
                      {brevoSaving
                        ? tr(language, 'Saving...', 'সংরক্ষণ হচ্ছে...')
                        : tr(language, 'Save Brevo OTP Settings', 'ব্রেভো ওটিপি সেভ করুন')}
                    </button>
                  </div>
                </form>

                {/* Send Test Verification Email */}
                <form onSubmit={handleSendTestEmail} className="border border-zinc-200 bg-[#F5F7FA] p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-zinc-700">
                    {tr(language, 'Test Brevo / Gmail OTP Delivery', 'ব্রেভো ইমেইল ডেলিভারি টেস্ট করুন')}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="email"
                      required
                      value={testEmailAddress}
                      onChange={(e) => setTestEmailAddress(e.target.value)}
                      placeholder={tr(language, 'Enter your Gmail to receive a test code', 'টেস্ট কোড পেতে আপনার জিমেইল লিখুন')}
                      className="flex-1 border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 px-3 py-2 text-xs focus:border-[#11245C] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={testEmailBusy}
                      className="px-4 py-2 border border-[#11245C] text-[#11245C] hover:bg-[#11245C] hover:text-white text-xs font-semibold transition-colors"
                    >
                      {testEmailBusy
                        ? tr(language, 'Sending...', 'পাঠানো হচ্ছে...')
                        : tr(language, 'Send Test Email', 'টেস্ট ইমেইল পাঠান')}
                    </button>
                  </div>
                </form>

                {/* Regenerate One-Time Recovery Codes */}
                <form onSubmit={handleRegenerateRecoveryCodes} className="border-t border-zinc-200 pt-4 space-y-2.5">
                  <p className="text-xs font-semibold text-zinc-700">
                    {tr(language, 'Generate / Rotate One-Time Backup Recovery Codes', 'বিকল্প ওয়ান-টাইম রিকভারি কোড তৈরি / পরিবর্তন')}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="password"
                      required
                      value={regenRecoveryPass}
                      onChange={(e) => setRegenRecoveryPass(e.target.value)}
                      placeholder={tr(language, 'Confirm current admin password *', 'বর্তমান অ্যাডমিন পাসওয়ার্ড লিখুন *')}
                      className="flex-1 border border-zinc-300 bg-[#F5F7FA] text-zinc-900 placeholder:text-zinc-400 px-3 py-2 text-xs focus:border-[#11245C] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={regenRecoveryBusy}
                      className="px-4 py-2 border border-[#11245C] text-[#11245C] hover:bg-[#11245C] hover:text-white text-xs font-semibold transition-colors"
                    >
                      {regenRecoveryBusy
                        ? tr(language, 'Generating...', 'তৈরি হচ্ছে...')
                        : tr(language, 'Generate 8 Recovery Codes', '৮টি রিকভারি কোড তৈরি করুন')}
                    </button>
                  </div>
                </form>
              </div>

              <div className="bg-white text-zinc-900 border border-[#11245C]/25 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <img
                      src="/shopnexa-bag-icon.png"
                      alt="SHOPNEXA MERIDIAN STORE App Icon"
                      className="w-14 h-14 rounded-2xl bg-white border border-[#11245C]/30 shadow-lg shrink-0 object-contain"
                    />
                    <div>
                      <p className="text-[11px] font-semibold tracking-[0.2em] text-[#11245C]">
                        {tr(language, 'COMPLETE MOBILE & DESKTOP APP (WITH ADMIN)', 'পরিপূর্ণ মোবাইল ও ডেস্কটপ অ্যাপ (অ্যাডমিনসহ)')}
                      </p>
                      <h3 className="font-display text-xl font-semibold text-zinc-900 mt-0.5">
                        <BrandWordmark text={tr(language, 'SHOPNEXA MERIDIAN STORE Full App', 'SHOPNEXA MERIDIAN STORE পরিপূর্ণ অ্যাপ')} />
                      </h3>
                      <p className="text-zinc-700 mt-0.5 leading-relaxed">
                        <BrandWordmark
                          text={tr(
                            language,
                            'Install SHOPNEXA MERIDIAN STORE as a standalone full-screen app on Android, iPhone, or Desktop. Includes full Storefront + Admin Dashboard menu & app-icon Admin shortcut.',
                            'কাস্টম সোনালি অ্যাপ আইকনসহ SHOPNEXA MERIDIAN STORE সরাসরি আপনার ফোন বা কম্পিউটারে পরিপূর্ণ অ্যাপ হিসেবে ইনস্টল করুন — এতে স্টোরফ্রন্টের পাশাপাশি অ্যাডমিন ড্যাশবোর্ড অপশনটিও সক্রিয় থাকবে।'
                          )}
                        />
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <PWAInstallButton
                      variant="banner"
                      alwaysVisible
                      includeAdminInLink
                      label={tr(language, 'Install Full App (With Admin)', 'অ্যাডমিনসহ পরিপূর্ণ অ্যাপ ইনস্টল করুন')}
                    />
                    <a
                      href="/?page=admin&install=1"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-3 border border-[#11245C]/45 bg-[#F5F7FA] hover:bg-[#11245C] text-[#11245C] hover:text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{tr(language, 'Open Home-Screen Install Link', 'ডাউনলোড লিংক খুলুন (হোম স্ক্রিন)')}</span>
                    </a>
                    {typeof window !== 'undefined' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyTextToClipboard(`${window.location.origin}/?page=admin&install=1`);
                          showToast(
                            ok
                              ? tr(language, 'Admin App Install Link copied! Open in phone Chrome to save on home screen.', 'অ্যাডমিন অ্যাপ ডাউনলোড লিংক কপি হয়েছে! ফোনের ক্রোমে খুললেই স্ক্রিনে ইনস্টল হবে।')
                              : tr(language, 'Copy failed', 'কপি করা যায়নি'),
                            ok ? 'success' : 'error'
                          );
                        }}
                        className="px-4 py-3 border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-[#0B1A44] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{tr(language, 'Copy Install Link', 'ডাউনলোড লিংক কপি')}</span>
                      </button>
                    )}
                    {siteForm.android_apk_url?.trim() ? (
                      <a
                        href={siteForm.android_apk_url.trim()}
                        download="SHOPNEXA-MERIDIAN-STORE.apk"
                        className="px-4 py-3 border border-emerald-300 bg-emerald-50 hover:bg-emerald-700 text-emerald-800 hover:text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{tr(language, 'Download Android .APK', 'অ্যান্ড্রয়েড .APK ডাউনলোড')}</span>
                      </a>
                    ) : (
                      typeof window !== 'undefined' && (
                        <a
                          href={`https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(window.location.origin)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-3 border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-[#0B1A44] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{tr(language, '1. Create Signed .APK (PWABuilder)', '১. অফিসিয়াল .APK তৈরি করুন')}</span>
                        </a>
                      )
                    )}
                    <label className="px-4 py-3 border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-[#0B1A44] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {apkUploading
                          ? tr(language, 'Uploading .APK...', 'আপলোড হচ্ছে...')
                          : tr(language, 'Upload .APK File', '.APK ফাইল আপলোড করুন')}
                      </span>
                      <input
                        type="file"
                        accept=".apk,application/vnd.android.package-archive"
                        disabled={apkUploading}
                        onChange={(e) => void handleUploadApkFile(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#11245C]/25 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#11245C]">
                      {tr(language, 'GitHub Push Hub', 'গিটহাব পুশ অপশন')}
                    </h3>
                    <p className="text-zinc-600 mt-1 leading-relaxed">
                      {tr(
                        language,
                        'Download a clean source-only ZIP (without .db, uploads, or node_modules), then sign in/sign up on GitHub to upload to ronivv290-glitch/Shopnexa.',
                        'কোনো অপ্রয়োজনীয় ডাটাবেজ বা ক্যাশ ফাইল ছাড়াই পরিষ্কার কোড জিপ ডাউনলোড করুন এবং নিচের বাটন থেকে গিটহাবে সাইন ইন বা সাইন আপ করে আপনার রিপোজিটরিতে পুশ/আপলোড করুন।'
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={githubZipBusy}
                    onClick={() => void handleDownloadGithubZip()}
                    className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {githubZipBusy
                        ? tr(language, 'Preparing Clean ZIP...', 'পরিষ্কার জিপ প্রস্তুত হচ্ছে...')
                        : tr(language, 'Download Clean GitHub ZIP', 'গিটহাব পরিষ্কার জিপ ডাউনলোড')}
                    </span>
                  </button>
                  <a
                    href="https://github.com/login?return_to=%2Fronivv290-glitch%2FShopnexa%2Fupload%2Fmain"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 bg-[#F5F7FA] border border-[#11245C]/40 hover:border-[#11245C] text-[#11245C] hover:bg-[#11245C] hover:text-white font-semibold flex items-center gap-2 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{tr(language, 'Sign In & Upload to GitHub', 'গিটহাব সাইন ইন ও আপলোড')}</span>
                  </a>
                  <a
                    href="https://github.com/new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 border border-zinc-300 hover:border-[#11245C] text-zinc-700 hover:text-[#0B1A44] font-semibold flex items-center gap-2 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{tr(language, 'Create New GitHub Repo', 'নতুন গিটহাব রিপোজিটরি খুলুন')}</span>
                  </a>
                  <a
                    href="https://github.com/signup"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 border border-zinc-300 hover:border-[#11245C] text-zinc-600 hover:text-zinc-900 font-semibold flex items-center gap-2 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{tr(language, 'Sign Up GitHub', 'গিটহাব সাইন আপ')}</span>
                  </a>
                </div>
              </div>

              <div className="bg-white border border-zinc-200 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      {tr(language, 'Complete Website A-to-Z Archive & Database Backup / Restore', 'সম্পূর্ণ ওয়েবসাইট জিপ ও ডাটাবেজ ব্যাকআপ / রিস্টোর')}
                    </h3>
                    <p className="text-zinc-600 mt-0.5">
                      <BrandWordmark
                        text={tr(
                          language,
                          'Download the complete SHOPNEXA MERIDIAN STORE website package (.zip), export your standalone SQLite database (.db), or restore a previously saved .zip (products + images) or .db backup so all your settings, products, images & orders stay intact after redeploying.',
                          'সম্পূর্ণ SHOPNEXA MERIDIAN STORE ওয়েবসাইট প্যাকেজ অথবা একক ডাটাবেজ ব্যাকআপ ডাউনলোড করুন, অথবা রি-ডিপ্লয় করার পর পূর্বের সংরক্ষিত জিপ (পণ্য ও ছবি) বা ডাটাবেজ ব্যাকআপ রিস্টোর করে সব পণ্য, ছবি, সেটিংস ও অর্ডার অক্ষুণ্ণ রাখুন।'
                        )}
                      />
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={zipBusy}
                      onClick={() => void handleDownloadFullZip()}
                      className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {zipBusy
                          ? tr(language, 'Preparing A–Z ZIP...', 'সম্পূর্ণ জিপ প্রস্তুত হচ্ছে...')
                          : tr(language, 'Download Full Website ZIP (A–Z)', 'সম্পূর্ণ ওয়েবসাইট জিপ ডাউনলোড')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadBackup()}
                      className="px-4 py-2 border border-zinc-300 text-zinc-700 hover:border-[#11245C] hover:text-[#0B1A44] font-semibold flex items-center gap-2 transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>{tr(language, 'Download Database (.db)', 'ডাটাবেজ ডাউনলোড')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={restoreBusy}
                      onClick={() => restoreInputRef.current?.click()}
                      className="px-4 py-2 border border-emerald-600 text-emerald-700 hover:bg-emerald-600 hover:text-white font-semibold flex items-center gap-2 transition-colors"
                    >
                      <Upload className="w-4 h-4" />
                      <span>{tr(language, 'Restore Backup (.zip / .db)', 'ব্যাকআপ রিস্টোর করুন')}</span>
                    </button>
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".db,.sqlite,.sqlite3,.zip,application/zip,application/octet-stream"
                      onChange={handleSelectRestoreFile}
                      className="hidden"
                    />
                  </div>
                </div>

                {restoreFile && (
                  <div className="border border-[#11245C]/30 bg-[#F5F7FA] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-[#11245C]">
                        {tr(language, 'Ready to restore:', 'রিস্টোরের জন্য প্রস্তুত:')}{' '}
                        <span className="text-zinc-900 font-mono">{restoreFile.name}</span> ({(restoreFile.size / 1024).toFixed(1)} {tr(language, 'KB', 'কিলোবাইট')})
                      </p>
                      <p className="text-zinc-500">
                        {tr(
                          language,
                          'All website settings, products, categories, coupons, orders & customer records will be restored from this backup file.',
                          'এই ব্যাকআপ ফাইল থেকে ওয়েবসাইটের সকল সেটিংস, পণ্য, ক্যাটাগরি, কুপন, অর্ডার ও ক্রেতাদের তথ্য রিস্টোর করা হবে।'
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={restoreBusy}
                        onClick={() => void handleConfirmRestoreBackup()}
                        className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white text-xs font-semibold transition-colors"
                      >
                        {restoreBusy ? tr(language, 'Restoring...', 'রিস্টোর হচ্ছে...') : tr(language, 'Confirm & Restore Now', 'নিশ্চিত করুন ও রিস্টোর করুন')}
                      </button>
                      <button
                        type="button"
                        disabled={restoreBusy}
                        onClick={() => setRestoreFile(null)}
                        className="px-3 py-2 border border-zinc-300 hover:border-[#11245C] text-zinc-600 text-xs font-semibold transition-colors"
                      >
                        {tr(language, 'Cancel', 'বাতিল')}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {blockedGmails.length > 0 && (
                <div className="bg-white border border-red-200 p-6 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-red-700">
                      {tr(language, 'Blocked Unauthorized Gmails (Admin Security Trap)', 'ব্লক করা অননুমোদিত জিমেইল (নিরাপত্তা ফাঁদ)')}
                    </h3>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {tr(
                        language,
                        'Anyone who entered a wrong Gmail during Step 3 admin verification was automatically blocked here.',
                        'ধাপ ৩ অ্যাডমিন যাচাইকরণে কেউ ভুল জিমেইল দিলে তা স্বয়ংক্রিয়ভাবে এখানে ব্লক হয়ে যায়।'
                      )}
                    </p>
                  </div>
                  <div className="space-y-2">
                    {blockedGmails.map((b: any) => (
                      <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2 text-xs">
                        <div>
                          <p className="font-mono text-red-700 font-semibold">{b.email}</p>
                          <p className="text-[11px] text-zinc-500">
                            {tr(language, 'Blocked at:', 'ব্লকের সময়:')} {b.blocked_at} {b.ip_address ? `• ${tr(language, 'IP:', 'আইপি:')} ${b.ip_address}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/admin/blocked-gmails/${b.id}`, {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${adminToken}` },
                            });
                            showToast(`${tr(language, 'Unblocked', 'আনব্লক হয়েছে:')} ${b.email}`, 'success');
                            await loadAllAdminData();
                          }}
                          className="px-3 py-1.5 border border-zinc-300 hover:border-[#11245C] text-zinc-600 hover:text-[#0B1A44] text-[11px] font-semibold transition-colors"
                        >
                          {tr(language, 'Unblock', 'আনব্লক')}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {errorLogs.length > 0 && (
                <div className="bg-white border border-zinc-200 p-6 space-y-2">
                  <h3 className="text-sm font-semibold text-zinc-900">
                    {tr(language, 'Recent Server Error Logs', 'সাম্প্রতিক সার্ভার ত্রুটি লগ')}
                  </h3>
                  {errorLogs.slice(0, 10).map((l: any) => (
                    <div key={l.id} className="font-mono text-[11px] text-red-700 border-b border-zinc-200 pb-1">
                      [{l.created_at}] {l.route}: {l.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {editingProduct.open && (
        <AdminProductEditor
          key={
            editingProduct.product
              ? `edit-${editingProduct.product.id}`
              : editingProduct.cloneFrom
              ? `clone-${editingProduct.cloneFrom.id}`
              : `new-${editingProduct.defaultType}`
          }
          initialProduct={editingProduct.product}
          cloneSource={editingProduct.cloneFrom || null}
          defaultType={editingProduct.defaultType}
          categories={categories}
          onClose={() => setEditingProduct({ open: false, product: null, cloneFrom: null, defaultType: 'own' })}
          onSaved={async () => {
            await Promise.all([refreshStore(true), loadAllAdminData()]);
          }}
        />
      )}

      {showGithubModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl text-zinc-800 border border-zinc-200 max-w-xl w-full p-6 space-y-5 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.2em] text-[#11245C]">
                  {tr(language, 'GITHUB PUSH HUB', 'গিটহাব সাইন ইন ও পুশ')}
                </p>
                  <p className="text-zinc-600 mt-0.5">
                    {tr(language, 'Sign In to GitHub & Push Clean Code', 'গিটহাবে সাইন ইন করে কোড পুশ করুন')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGithubModal(false)}
                  className="text-zinc-500 hover:text-zinc-900 px-2 py-1 border border-zinc-300"
                >
                  {tr(language, 'Close', 'বন্ধ করুন')}
                </button>
              </div>

              <div className="space-y-2 text-zinc-600 leading-relaxed bg-white border border-zinc-200 p-4">
                <p className="font-semibold text-zinc-900">
                  {tr(language, '2 Easy Steps to Push New Clean Website:', 'নতুন পরিষ্কার ওয়েবসাইট গিটহাবে পুশ করার ২টি সহজ ধাপ:')}
                </p>
                <ol className="list-decimal list-inside space-y-1.5">
                  <li>
                    {tr(
                      language,
                      'Download Clean GitHub ZIP (zero demo products, zero old .db files). Unzip it on your device.',
                      'নিচের বাটন থেকে পরিষ্কার গিটহাব জিপ ডাউনলোড করে আনজিপ করুন (এতে কোনো ডেমো প্রোডাক্ট বা পুরোনো ডাটাবেজ নেই)।'
                    )}
                  </li>
                  <li>
                    {tr(
                      language,
                      'Click "Sign In GitHub" below to sign into ronivv290-glitch/Shopnexa and upload/commit the unzipped files to main branch.',
                      '"গিটহাবে সাইন ইন ও পুশ" বোতামে চাপ দিয়ে আপনার অ্যাকাউন্টে লগইন করে মূল ব্রাঞ্চে ফাইলগুলো আপলোড করুন।'
                    )}
                  </li>
                </ol>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={githubZipBusy}
                  onClick={() => void handleDownloadGithubZip()}
                  className="px-4 py-3 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {githubZipBusy
                      ? tr(language, 'Preparing Clean ZIP...', 'পরিষ্কার জিপ প্রস্তুত হচ্ছে...')
                      : tr(language, '1. Download Clean GitHub ZIP', '১. পরিষ্কার গিটহাব জিপ ডাউনলোড')}
                  </span>
                </button>

                <a
                  href="https://github.com/login?return_to=%2Fronivv290-glitch%2FShopnexa%2Fupload%2Fmain"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{tr(language, '2. Sign In GitHub & Push', '২. গিটহাবে সাইন ইন ও পুশ')}</span>
                </a>

                <a
                  href="https://github.com/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 border border-zinc-300 hover:border-[#11245C] text-zinc-600 hover:text-[#0B1A44] font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{tr(language, 'Create New GitHub Repo', 'নতুন গিটহাব রিপোজিটরি খুলুন')}</span>
                </a>

                <a
                  href="https://github.com/signup"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 border border-zinc-300 hover:border-[#11245C] text-zinc-600 hover:text-zinc-900 font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{tr(language, 'Sign Up GitHub', 'নতুন গিটহাব সাইন আপ')}</span>
                </a>
              </div>
          </div>
        </div>
      )}

      {freshRecoveryCodes && freshRecoveryCodes.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl text-zinc-800 border border-zinc-200 max-w-lg w-full p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200 pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.2em] text-[#11245C]">
                  {tr(language, 'SAVE THESE CODES SAFELY', 'এই কোডগুলো নিরাপদ জায়গায় সংরক্ষণ করুন')}
                </p>
                <h3 className="font-display text-xl font-semibold text-zinc-900 mt-0.5">
                  {tr(language, 'One-Time Admin Recovery Codes', 'অ্যাডমিন ওয়ান-টাইম রিকভারি কোড')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFreshRecoveryCodes(null)}
                className="text-zinc-500 hover:text-zinc-900 px-2 py-1 border border-zinc-300"
              >
                {tr(language, 'Close', 'বন্ধ করুন')}
              </button>
            </div>
            <p className="text-zinc-600 leading-relaxed">
              {tr(
                language,
                'Use any of these single-use codes if Gmail OTP verification is unavailable. For your security, they are hashed on the server and will NOT be shown again.',
                'যদি কখনো জিমেইল ভেরিফিকেশন কোড না পান তবে এই কোডগুলোর যেকোনো একটি একবার করে ব্যবহার করে লগইন করতে পারবেন। নিরাপত্তার জন্য এগুলো আর দ্বিতীয়বার দেখানো হবে না।'
              )}
            </p>
            <div className="grid grid-cols-2 gap-2 bg-white border border-zinc-200 p-4 font-mono text-sm text-[#11245C]">
              {freshRecoveryCodes.map((code) => (
                <div key={code} className="px-2 py-1 bg-[#F5F7FA] border border-zinc-300 text-center">
                  {code}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(freshRecoveryCodes.join('\n'));
                    showToast(tr(language, 'Recovery codes copied', 'রিকভারি কোড কপি হয়েছে'), 'success');
                  } catch {
                    showToast(tr(language, 'Copy manually from box above', 'উপর থেকে কোডগুলো কপি করে রাখুন'), 'info');
                  }
                }}
                className="px-4 py-2 bg-[#11245C] hover:bg-[#0B1A44] text-white font-semibold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{tr(language, 'Copy All Codes', 'সব কোড কপি করুন')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob(
                    [`SHOPNEXA MERIDIAN STORE Admin One-Time Recovery Codes\n\n${freshRecoveryCodes.join('\n')}\n`],
                    { type: 'text/plain;charset=utf-8' }
                  );
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'shopnexa-admin-recovery-codes.txt';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 5000);
                }}
                className="px-4 py-2 border border-zinc-300 hover:border-[#11245C] text-zinc-900 font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{tr(language, 'Download .txt', 'টেক্সট ফাইল ডাউনলোড')}</span>
              </button>
              <button
                type="button"
                onClick={() => setFreshRecoveryCodes(null)}
                className="ml-auto px-4 py-2 border border-emerald-600 text-emerald-700 hover:bg-emerald-100 font-semibold"
              >
                {tr(language, 'I Have Saved These Codes', 'আমি কোডগুলো সেভ করেছি')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
