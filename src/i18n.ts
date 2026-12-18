import type { CustomerAddress } from './types.ts';

export type LanguageCode = 'en' | 'bn' | 'ar' | 'es';

export const CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'BDT', symbol: '৳', label: 'BDT (৳)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)' },
  { code: 'AED', symbol: 'د.إ', label: 'AED' },
  { code: 'SAR', symbol: 'ر.س', label: 'SAR' },
  { code: 'MYR', symbol: 'RM', label: 'MYR (RM)' },
  { code: 'SGD', symbol: 'S$', label: 'SGD' },
  { code: 'CAD', symbol: 'C$', label: 'CAD' },
  { code: 'AUD', symbol: 'A$', label: 'AUD' },
  { code: 'INR', symbol: '₹', label: 'INR (₹)' },
] as const;

const CURRENCY_LABELS_BN: Record<string, string> = {
  USD: 'ডলার ($)',
  BDT: 'টাকা (৳)',
  EUR: 'ইউরো (€)',
  GBP: 'পাউন্ড (£)',
  AED: 'দিরহাম (د.إ)',
  SAR: 'সৌদি রিয়াল (ر.س)',
  MYR: 'মালয়েশিয়ান রিঙ্গিত (RM)',
  SGD: 'সিঙ্গাপুর ডলার (S$)',
  CAD: 'কানাডিয়ান ডলার (C$)',
  AUD: 'অস্ট্রেলিয়ান ডলার (A$)',
  INR: 'রুপি (₹)',
};

export function getCurrencyLabel(code: string, lang: LanguageCode): string {
  const upper = (code || 'USD').toUpperCase();
  if (lang === 'bn' && CURRENCY_LABELS_BN[upper]) {
    return CURRENCY_LABELS_BN[upper];
  }
  return CURRENCIES.find((c) => c.code === upper)?.label || upper;
}

const BENGALI_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function normalizeNumericInput(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/[০-৯٠-٩]/g, (d) => BENGALI_DIGIT_MAP[d] ?? d)
    .replace(/[৳$€£₹,\s]/g, '')
    .trim();
}

export function convertCurrency(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rates: Record<string, number>
): number {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const from = (fromCurrency || 'USD').toUpperCase();
  const to = (toCurrency || 'USD').toUpperCase();
  if (from === to) return safeAmount;
  const fromRate = rates[from] && rates[from] > 0 ? rates[from] : 1;
  const toRate = rates[to] && rates[to] > 0 ? rates[to] : 1;
  return (safeAmount / fromRate) * toRate;
}

export function formatCurrency(
  amount: number,
  currency: string,
  rates: Record<string, number>,
  sourceCurrency = 'USD'
): string {
  const converted = convertCurrency(amount, sourceCurrency, currency, rates);
  const meta = CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0];
  const decimals = currency === 'BDT' || currency === 'INR' ? 0 : 2;
  return `${meta.symbol}${converted.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function tr(lang: LanguageCode, enText: string, bnText: string, arText?: string, esText?: string): string {
  if (lang === 'bn') return bnText;
  if (lang === 'ar' && arText) return arText;
  if (lang === 'es' && esText) return esText;
  return enText;
}

export const BD_DIVISIONS: Array<{ value: string; en: string; bn: string }> = [
  { value: 'Dhaka', en: 'Dhaka Division', bn: 'ঢাকা বিভাগ' },
  { value: 'Chattogram', en: 'Chattogram Division', bn: 'চট্টগ্রাম বিভাগ' },
  { value: 'Rajshahi', en: 'Rajshahi Division', bn: 'রাজশাহী বিভাগ' },
  { value: 'Khulna', en: 'Khulna Division', bn: 'খুলনা বিভাগ' },
  { value: 'Barishal', en: 'Barishal Division', bn: 'বরিশাল বিভাগ' },
  { value: 'Sylhet', en: 'Sylhet Division', bn: 'সিলেট বিভাগ' },
  { value: 'Rangpur', en: 'Rangpur Division', bn: 'রংপুর বিভাগ' },
  { value: 'Mymensingh', en: 'Mymensingh Division', bn: 'ময়মনসিংহ বিভাগ' },
];

export const BD_DISTRICTS: Array<{ en: string; bn: string }> = [
  { en: 'Dhaka', bn: 'ঢাকা' },
  { en: 'Faridpur', bn: 'ফরিদপুর' },
  { en: 'Gazipur', bn: 'গাজীপুর' },
  { en: 'Gopalganj', bn: 'গোপালগঞ্জ' },
  { en: 'Kishoreganj', bn: 'কিশোরগঞ্জ' },
  { en: 'Madaripur', bn: 'মাদারীপুর' },
  { en: 'Manikganj', bn: 'মানিকগঞ্জ' },
  { en: 'Munshiganj', bn: 'মুন্সিগঞ্জ' },
  { en: 'Narayanganj', bn: 'নারায়ণগঞ্জ' },
  { en: 'Narsingdi', bn: 'নরসিংদী' },
  { en: 'Rajbari', bn: 'রাজবাড়ী' },
  { en: 'Shariatpur', bn: 'শরীয়তপুর' },
  { en: 'Tangail', bn: 'টাঙ্গাইল' },
  { en: 'Chattogram', bn: 'চট্টগ্রাম' },
  { en: 'Bandarban', bn: 'বান্দরবান' },
  { en: 'Brahmanbaria', bn: 'ব্রাহ্মণবাড়িয়া' },
  { en: 'Chandpur', bn: 'চাঁদপুর' },
  { en: 'Comilla', bn: 'কুমিল্লা' },
  { en: "Cox's Bazar", bn: 'কক্সবাজার' },
  { en: 'Feni', bn: 'ফেনী' },
  { en: 'Khagrachhari', bn: 'খাগড়াছড়ি' },
  { en: 'Lakshmipur', bn: 'লক্ষ্মীপুর' },
  { en: 'Noakhali', bn: 'নোয়াখালী' },
  { en: 'Rangamati', bn: 'রাঙ্গামাটি' },
  { en: 'Rajshahi', bn: 'রাজশাহী' },
  { en: 'Bogura', bn: 'বগুড়া' },
  { en: 'Chapainawabganj', bn: 'চাঁপাইনবাবগঞ্জ' },
  { en: 'Joypurhat', bn: 'জয়পুরহাট' },
  { en: 'Naogaon', bn: 'নওগাঁ' },
  { en: 'Natore', bn: 'নাটোর' },
  { en: 'Pabna', bn: 'পাবনা' },
  { en: 'Sirajganj', bn: 'সিরাজগঞ্জ' },
  { en: 'Khulna', bn: 'খুলনা' },
  { en: 'Bagerhat', bn: 'বাগেরহাট' },
  { en: 'Chuadanga', bn: 'চুয়াডাঙ্গা' },
  { en: 'Jashore', bn: 'যশোর' },
  { en: 'Jhenaidah', bn: 'ঝিনাইদহ' },
  { en: 'Kushtia', bn: 'কুষ্টিয়া' },
  { en: 'Magura', bn: 'মাগুরা' },
  { en: 'Meherpur', bn: 'মেহেরপুর' },
  { en: 'Narail', bn: 'নড়াইল' },
  { en: 'Satkhira', bn: 'সাতক্ষীরা' },
  { en: 'Barishal', bn: 'বরিশাল' },
  { en: 'Barguna', bn: 'বরগুনা' },
  { en: 'Bhola', bn: 'ভোলা' },
  { en: 'Jhalokati', bn: 'ঝালকাঠি' },
  { en: 'Patuakhali', bn: 'পটুয়াখালী' },
  { en: 'Pirojpur', bn: 'পিরোজপুর' },
  { en: 'Sylhet', bn: 'সিলেট' },
  { en: 'Habiganj', bn: 'হবিগঞ্জ' },
  { en: 'Moulvibazar', bn: 'মৌলভীবাজার' },
  { en: 'Sunamganj', bn: 'সুনামগঞ্জ' },
  { en: 'Rangpur', bn: 'রংপুর' },
  { en: 'Dinajpur', bn: 'দিনাজপুর' },
  { en: 'Gaibandha', bn: 'গাইবান্ধা' },
  { en: 'Kurigram', bn: 'কুড়িগ্রাম' },
  { en: 'Lalmonirhat', bn: 'লালমনিরহাট' },
  { en: 'Nilphamari', bn: 'নীলফামারী' },
  { en: 'Panchagarh', bn: 'পঞ্চগড়' },
  { en: 'Thakurgaon', bn: 'ঠাকুরগাঁও' },
  { en: 'Mymensingh', bn: 'ময়মনসিংহ' },
  { en: 'Jamalpur', bn: 'জামালপুর' },
  { en: 'Netrokona', bn: 'নেত্রকোণা' },
  { en: 'Sherpur', bn: 'শেরপুর' },
];

export const DELIVERY_COUNTRIES: Array<{ value: string; en: string; bn: string }> = [
  { value: 'Bangladesh', en: 'Bangladesh', bn: 'বাংলাদেশ' },
  { value: 'United States', en: 'United States', bn: 'যুক্তরাষ্ট্র' },
  { value: 'United Kingdom', en: 'United Kingdom', bn: 'যুক্তরাজ্য' },
  { value: 'United Arab Emirates', en: 'United Arab Emirates', bn: 'সংযুক্ত আরব আমিরাত' },
  { value: 'Saudi Arabia', en: 'Saudi Arabia', bn: 'সৌদি আরব' },
  { value: 'Malaysia', en: 'Malaysia', bn: 'মালয়েশিয়া' },
  { value: 'Singapore', en: 'Singapore', bn: 'সিঙ্গাপুর' },
  { value: 'India', en: 'India', bn: 'ভারত' },
  { value: 'Canada', en: 'Canada', bn: 'কানাডা' },
  { value: 'Australia', en: 'Australia', bn: 'অস্ট্রেলিয়া' },
  { value: 'Germany', en: 'Germany', bn: 'জার্মানি' },
  { value: 'France', en: 'France', bn: 'ফ্রান্স' },
  { value: 'International', en: 'Other / International', bn: 'অন্যান্য দেশ (আন্তর্জাতিক)' },
];

const CATEGORY_TRANSLATIONS_BN: Record<string, string> = {
  Accessories: 'এক্সেসরিজ',
  Bags: 'ব্যাগ ও লাগেজ',
  'Beauty & Personal Care': 'সৌন্দর্য ও ব্যক্তিগত যত্ন',
  Computers: 'কম্পিউটার ও ল্যাপটপ',
  Electronics: 'ইলেকট্রনিক্স',
  'Home & Living': 'হোম ও লিভিং',
  'Kitchen Products': 'কিচেন পণ্য',
  Lifestyle: 'লাইফস্টাইল',
  "Men's Fashion": 'ছেলেদের ফ্যাশন',
  'Mobile Accessories': 'মোবাইল এক্সেসরিজ',
  'Other Categories': 'অন্যান্য ক্যাটাগরি',
  Shoes: 'জুতা',
  'Sports & Outdoors': 'খেলাধুলা ও আউটডোর',
  Toys: 'খেলনা',
  Watches: 'ঘড়ি',
  "Women's Fashion": 'মেয়েদের ফ্যাশন',
};

const CATEGORY_TRANSLATIONS_AR: Record<string, string> = {
  Accessories: 'إكسسوارات',
  Bags: 'حقائب وأمتعة',
  'Beauty & Personal Care': 'الجمال والعناية الشخصية',
  Computers: 'أجهزة الكمبيوتر واللابتوب',
  Electronics: 'إلكترونيات',
  'Home & Living': 'المنزل والمعيشة',
  'Kitchen Products': 'منتجات المطبخ',
  Lifestyle: 'أسلوب الحياة',
  "Men's Fashion": 'أزياء رجالية',
  'Mobile Accessories': 'إكسسوارات الجوال',
  'Other Categories': 'فئات أخرى',
  Shoes: 'أحذية',
  'Sports & Outdoors': 'الرياضة والهواء الطلق',
  Toys: 'ألعاب',
  Watches: 'ساعات',
  "Women's Fashion": 'أزياء نسائية',
};

const CATEGORY_TRANSLATIONS_ES: Record<string, string> = {
  Accessories: 'Accesorios',
  Bags: 'Bolsos y Equipaje',
  'Beauty & Personal Care': 'Belleza y Cuidado Personal',
  Computers: 'Computadoras y Laptops',
  Electronics: 'Electrónica',
  'Home & Living': 'Hogar y Vida',
  'Kitchen Products': 'Productos de Cocina',
  Lifestyle: 'Estilo de Vida',
  "Men's Fashion": 'Moda Masculina',
  'Mobile Accessories': 'Accesorios Móviles',
  'Other Categories': 'Otras Categorías',
  Shoes: 'Calzado',
  'Sports & Outdoors': 'Deportes y Aire Libre',
  Toys: 'Juguetes',
  Watches: 'Relojes',
  "Women's Fashion": 'Moda Femenina',
};

export function translateCategory(name: string | undefined, lang: LanguageCode): string {
  if (!name) return '';
  if (lang === 'bn') return CATEGORY_TRANSLATIONS_BN[name] || name;
  if (lang === 'ar') return CATEGORY_TRANSLATIONS_AR[name] || name;
  if (lang === 'es') return CATEGORY_TRANSLATIONS_ES[name] || name;
  const reverse = Object.entries(CATEGORY_TRANSLATIONS_BN).find(([, bn]) => bn === name);
  return reverse ? reverse[0] : name;
}

const ORDER_STATUS_BN: Record<string, string> = {
  Pending: 'অপেক্ষমাণ',
  Confirmed: 'নিশ্চিত হয়েছে',
  Processing: 'প্রস্তুত হচ্ছে',
  'Ready to Ship': 'পাঠানোর জন্য প্রস্তুত',
  Shipped: 'কুরিয়ারে পাঠানো হয়েছে',
  'Out for Delivery': 'ডেলিভারির পথে',
  Delivered: 'ডেলিভারি সম্পন্ন',
  Cancelled: 'বাতিল হয়েছে',
  Returned: 'ফেরত পাঠানো হয়েছে',
  Refunded: 'টাকা ফেরত',
};

const ORDER_STATUS_AR: Record<string, string> = {
  Pending: 'قيد الانتظار',
  Confirmed: 'تم التأكيد',
  Processing: 'قيد التجهيز',
  'Ready to Ship': 'جاهز للشحن',
  Shipped: 'تم الشحن',
  'Out for Delivery': 'في طريقه للتوصيل',
  Delivered: 'تم التوصيل',
  Cancelled: 'ملغي',
  Returned: 'مرتجع',
  Refunded: 'مسترد',
};

const ORDER_STATUS_ES: Record<string, string> = {
  Pending: 'Pendiente',
  Confirmed: 'Confirmado',
  Processing: 'Procesando',
  'Ready to Ship': 'Listo para enviar',
  Shipped: 'Enviado',
  'Out for Delivery': 'En reparto',
  Delivered: 'Entregado',
  Cancelled: 'Cancelado',
  Returned: 'Devuelto',
  Refunded: 'Reembolsado',
};

export function translateOrderStatus(status: string, lang: LanguageCode): string {
  if (lang === 'bn') return ORDER_STATUS_BN[status] || status;
  if (lang === 'ar') return ORDER_STATUS_AR[status] || status;
  if (lang === 'es') return ORDER_STATUS_ES[status] || status;
  const reverse = Object.entries(ORDER_STATUS_BN).find(([, bn]) => bn === status);
  return reverse ? reverse[0] : status;
}

const PAYMENT_STATUS_BN: Record<string, string> = {
  pending: 'অপেক্ষমাণ',
  verified: 'যাচাইকৃত',
  paid: 'পরিশোধিত',
  failed: 'ব্যর্থ',
  refunded: 'রিফান্ডকৃত',
};

const PAYMENT_STATUS_AR: Record<string, string> = {
  pending: 'قيد الانتظار',
  verified: 'تم التحقق',
  paid: 'مدفوع',
  failed: 'فشل',
  refunded: 'مسترد',
};

const PAYMENT_STATUS_ES: Record<string, string> = {
  pending: 'Pendiente',
  verified: 'Verificado',
  paid: 'Pagado',
  failed: 'Fallido',
  refunded: 'Reembolsado',
};

export function translatePaymentStatus(status: string, lang: LanguageCode): string {
  const key = status.toLowerCase();
  if (lang === 'bn') return PAYMENT_STATUS_BN[key] || status;
  if (lang === 'ar') return PAYMENT_STATUS_AR[key] || status;
  if (lang === 'es') return PAYMENT_STATUS_ES[key] || status;
  return status;
}

export function translateCountry(country: string | undefined, lang: LanguageCode): string {
  if (!country) return '';
  if (country.toLowerCase() === 'international') {
    if (lang === 'bn') return 'আন্তর্জাতিক';
    if (lang === 'ar') return 'دولي';
    if (lang === 'es') return 'Internacional';
    return 'International';
  }
  const match = DELIVERY_COUNTRIES.find(
    (c) => c.value.toLowerCase() === country.toLowerCase() || c.bn === country
  );
  if (!match) return country;
  return lang === 'bn' ? match.bn : match.en;
}

const COLOR_NAME_BN: Record<string, string> = {
  black: 'কালো',
  white: 'সাদা',
  red: 'লাল',
  blue: 'নীল',
  green: 'সবুজ',
  gold: 'সোনালি',
  golden: 'সোনালি',
  silver: 'রুপালি',
  brown: 'বাদামী',
  gray: 'ধূসর',
  grey: 'ধূসর',
  maroon: 'মেরুন',
  'navy blue': 'নেভি ব্লু',
  navy: 'নেভি ব্লু',
  yellow: 'হলুদ',
  pink: 'গোলাপি',
  orange: 'কমলা',
  purple: 'বেগুনি',
  violet: 'বেগুনি',
  beige: 'বেইজ',
  khaki: 'খাকি',
  cream: 'ক্রিম',
  sky: 'আকাশি',
  'sky blue': 'আকাশি নীল',
  olive: 'অলিভ',
  tan: 'ট্যান',
};

const COLOR_NAME_AR: Record<string, string> = {
  black: 'أسود',
  white: 'أبيض',
  red: 'أحمر',
  blue: 'أزرق',
  green: 'أخضر',
  gold: 'ذهبي',
  golden: 'ذهبي',
  silver: 'فضي',
  brown: 'بني',
  gray: 'رمادي',
  grey: 'رمادي',
  navy: 'كحلي',
  'navy blue': 'كحلي',
  yellow: 'أصفر',
  pink: 'وردي',
  orange: 'برتقالي',
  purple: 'بنفسجي',
  beige: 'بيج',
};

const COLOR_NAME_ES: Record<string, string> = {
  black: 'Negro',
  white: 'Blanco',
  red: 'Rojo',
  blue: 'Azul',
  green: 'Verde',
  gold: 'Dorado',
  golden: 'Dorado',
  silver: 'Plateado',
  brown: 'Marrón',
  gray: 'Gris',
  grey: 'Gris',
  navy: 'Azul marino',
  'navy blue': 'Azul marino',
  yellow: 'Amarillo',
  pink: 'Rosa',
  orange: 'Naranja',
  purple: 'Morado',
  beige: 'Beige',
};

export function translateColorName(colorName: string | undefined, lang: LanguageCode): string {
  if (!colorName) return '';
  const trimmed = colorName.trim();
  const key = trimmed.toLowerCase();
  if (lang === 'bn') return COLOR_NAME_BN[key] || trimmed;
  if (lang === 'ar') return COLOR_NAME_AR[key] || trimmed;
  if (lang === 'es') return COLOR_NAME_ES[key] || trimmed;
  const reverse = Object.entries(COLOR_NAME_BN).find(([, bn]) => bn === trimmed);
  return reverse ? reverse[0].replace(/\b\w/g, (c) => c.toUpperCase()) : trimmed;
}

export function translateDivision(division: string | undefined, lang: LanguageCode): string {
  if (!division) return '';
  const match = BD_DIVISIONS.find(
    (d) => d.value.toLowerCase() === division.toLowerCase() || d.bn === division
  );
  if (!match) return division;
  return lang === 'bn' ? match.bn : match.en;
}

export function translateDistrict(district: string | undefined, lang: LanguageCode): string {
  if (!district) return '';
  if (district.toLowerCase() === 'all') {
    return lang === 'bn' ? 'সব জেলা' : 'All Districts';
  }
  const match = BD_DISTRICTS.find(
    (d) => d.en.toLowerCase() === district.toLowerCase() || d.bn === district
  );
  if (!match) return district;
  return lang === 'bn' ? match.bn : match.en;
}

export function translateAddressLabel(label: string | undefined, lang: LanguageCode): string {
  const clean = (label || '').trim();
  if (!clean) return lang === 'bn' ? 'বাসা' : 'Home';
  const low = clean.toLowerCase();
  if (low === 'home' || clean === 'বাসা' || clean === 'বাড়ি') return lang === 'bn' ? 'বাসা' : 'Home';
  if (low === 'office' || clean === 'অফিস' || clean === 'কর্মস্থল') return lang === 'bn' ? 'অফিস' : 'Office';
  return clean;
}

export function translatePaymentGatewayName(
  gateway: string,
  displayName: string | undefined,
  lang: LanguageCode
): string {
  const g = (gateway || '').toLowerCase();
  const clean = (displayName || '').trim();
  if (lang === 'bn') {
    if (g === 'bkash') {
      if (!clean || /bkash/i.test(clean)) return 'বিকাশ (বাংলাদেশ)';
    }
    if (g === 'nagad') {
      if (!clean || /nagad/i.test(clean)) return 'নগদ (বাংলাদেশ)';
    }
    if (g === 'cod') {
      if (!clean || /cash on delivery/i.test(clean)) return 'ক্যাশ অন ডেলিভারি (বাংলাদেশ)';
    }
    if (g === 'international_card') {
      if (!clean || /card|visa|mastercard|international/i.test(clean)) return 'আন্তর্জাতিক কার্ড (বিশ্বব্যাপী)';
    }
    return clean;
  }
  if (g === 'bkash' && (!clean || /বিকাশ/.test(clean))) return 'bKash (Bangladesh)';
  if (g === 'nagad' && (!clean || /নগদ/.test(clean))) return 'Nagad (Bangladesh)';
  if (g === 'cod' && (!clean || /ক্যাশ অন ডেলিভারি/.test(clean))) return 'Cash on Delivery (Bangladesh)';
  if (g === 'international_card' && (!clean || /আন্তর্জাতিক কার্ড/.test(clean))) return 'International Card';
  return clean;
}

export function translatePaymentInstructions(
  gateway: string,
  instructions: string | undefined,
  merchantNumber: string | undefined,
  lang: LanguageCode
): string {
  const clean = (instructions || '').trim();
  const g = (gateway || '').toLowerCase();
  const num = (merchantNumber || '').trim() || '01750915295';

  if (lang === 'bn') {
    if (g === 'bkash' && (!clean || /Send Money or Payment to bKash/i.test(clean))) {
      return `আমাদের বিকাশ নম্বর ${num}-এ সেন্ড মানি বা পেমেন্ট করুন এবং নিচে কেবল আপনার ট্রানজেকশন আইডি লিখুন। কখনোই পিন বা ওটিপি দেবেন না।`;
    }
    if (g === 'nagad' && (!clean || /Send Money or Payment to Nagad/i.test(clean))) {
      return `আমাদের নগদ নম্বর ${num}-এ সেন্ড মানি বা পেমেন্ট করুন এবং নিচে কেবল আপনার ট্রানজেকশন আইডি লিখুন। কখনোই পিন বা ওটিপি দেবেন না।`;
    }
    if (g === 'cod' && (!clean || /Pay in cash upon delivery/i.test(clean))) {
      return 'বাংলাদেশের যেকোনো ঠিকানায় পণ্য হাতে পেয়ে নগদ টাকায় পরিশোধ করুন।';
    }
    if (g === 'international_card' && (!clean || /international Visa|Mastercard/i.test(clean))) {
      return 'বাংলাদেশের বাইরের অর্ডারের জন্য নিরাপদ আন্তর্জাতিক ভিসা / মাস্টারকার্ড বা গ্লোবাল গেটওয়ে দিয়ে পেমেন্ট করুন।';
    }
    return clean;
  }

  if (g === 'bkash' && (!clean || /বিকাশ নম্বর/.test(clean))) {
    return `Send Money or Payment to bKash number ${num} and enter only your Transaction ID below. Never enter PIN or OTP.`;
  }
  if (g === 'nagad' && (!clean || /নগদ নম্বর/.test(clean))) {
    return `Send Money or Payment to Nagad number ${num} and enter only your Transaction ID below. Never enter PIN or OTP.`;
  }
  if (g === 'cod' && (!clean || /হাতে পেয়ে নগদ/.test(clean))) {
    return 'Pay in cash upon delivery across Bangladesh.';
  }
  if (g === 'international_card' && (!clean || /আন্তর্জাতিক ভিসা/.test(clean))) {
    return 'Pay securely via international Visa / Mastercard or global gateway for orders outside Bangladesh.';
  }
  return clean;
}

export function translateShippingZoneName(name: string | undefined, lang: LanguageCode): string {
  const clean = (name || '').trim();
  if (!clean) return lang === 'bn' ? 'সাধারণ ডেলিভারি' : 'Standard';
  const map: Record<string, string> = {
    'Rangpur Hub Express': 'রংপুর হাব এক্সপ্রেস',
    'Dhaka Metro Express': 'ঢাকা মেট্রো এক্সপ্রেস',
    'Bangladesh Nationwide': 'সারা বাংলাদেশ ডেলিভারি',
    'International Priority': 'আন্তর্জাতিক অগ্রাধিকার ডেলিভারি',
    Standard: 'সাধারণ ডেলিভারি',
  };
  if (lang === 'bn') return map[clean] || clean;
  const reverse = Object.entries(map).find(([, bn]) => bn === clean);
  return reverse ? reverse[0] : clean;
}

export function translateEstimatedDelivery(est: string | undefined, lang: LanguageCode): string {
  const clean = (est || '').trim();
  if (!clean) return '';
  if (lang === 'bn') {
    const exactMap: Record<string, string> = {
      '24 Hours': '২৪ ঘণ্টা',
      '24–48 Hours': '২৪–৪৮ ঘণ্টা',
      '24-48 Hours': '২৪–৪৮ ঘণ্টা',
      '2–5 Business Days': '২–৫ কর্মদিবস',
      '2-5 Business Days': '২–৫ কর্মদিবস',
      '3–7 Business Days': '৩–৭ কর্মদিবস',
      '3-7 Business Days': '৩–৭ কর্মদিবস',
      '5–12 Business Days': '৫–১২ কর্মদিবস',
      '5-12 Business Days': '৫–১২ কর্মদিবস',
      'Worldwide Free Shipping': 'সারা বিশ্বে ফ্রি ডেলিভারি',
    };
    if (exactMap[clean]) return exactMap[clean];
    return clean
      .replace(/Business Days?/gi, 'কর্মদিবস')
      .replace(/Hours?/gi, 'ঘণ্টা')
      .replace(/Days?/gi, 'দিন');
  }
  return clean
    .replace(/কর্মদিবস/g, 'Business Days')
    .replace(/ঘণ্টা/g, 'Hours')
    .replace(/দিন/g, 'Days');
}

export function translateCourierName(name: string | undefined, lang: LanguageCode): string {
  const clean = (name || '').trim();
  if (!clean) return '';
  if (lang !== 'bn') return clean;
  const map: Record<string, string> = {
    'Steadfast Courier': 'স্টেডফাস্ট কুরিয়ার',
    'Pathao Courier': 'পাঠাও কুরিয়ার',
    'RedX Express': 'রেডএক্স এক্সপ্রেস',
    'DHL Express Global': 'ডিএইচএল এক্সপ্রেস গ্লোবাল',
  };
  return map[clean] || clean;
}

const KNOWN_SITE_DEFAULTS: Array<{ en: string; bn: string }> = [
  {
    en: 'SHOPNEXA MERIDIAN STORE – THE FUTURE OF SHOPPING',
    bn: 'SHOPNEXA MERIDIAN STORE – কেনাকাটার ভবিষ্যৎ',
  },
  {
    en: 'THE FUTURE OF SHOPPING 🛍️',
    bn: 'কেনাকাটার ভবিষ্যৎ 🛍️',
  },
  {
    en: 'THE FUTURE OF SHOPPING',
    bn: 'কেনাকাটার ভবিষ্যৎ',
  },
  {
    en: 'SHOP • DISCOVER • ENJOY',
    bn: 'শপ • ডিসকভার • এনজয়',
  },
  {
    en: 'Curated Luxury, Direct & Global Discovery',
    bn: 'সংগ্রহীত লাক্সারি, সরাসরি পণ্য এবং বিশ্বস্ত গ্লোবাল পার্টনার কালেকশন',
  },
  {
    en: 'A global shopping destination uniting direct-from-vault SHOPNEXA MERIDIAN STORE editions with verified international partner collections.',
    bn: 'একটি বিশ্বব্যাপী শপিং গন্তব্য যেখানে SHOPNEXA MERIDIAN STORE-এর নিজস্ব প্রিমিয়াম কালেকশন ও যাচাইকৃত আন্তর্জাতিক পার্টনার পণ্য একসাথে পাওয়া যায়।',
  },
  {
    en: 'Explore Collection',
    bn: 'কালেকশন দেখুন',
  },
  {
    en: 'Rangpur, Bangladesh · Global Fulfillment',
    bn: 'রংপুর, বাংলাদেশ · বিশ্বব্যাপী ডেলিভারি',
  },
  {
    en: 'Shop direct luxury goods and verified international trusted partner discoveries on SHOPNEXA MERIDIAN STORE.',
    bn: 'SHOPNEXA MERIDIAN STORE-এ সরাসরি প্রিমিয়াম পণ্য এবং যাচাইকৃত আন্তর্জাতিক বিশ্বস্ত পার্টনার পণ্য কিনুন।',
  },
  {
    en: 'Message @ShoponexaMarketplaceSuport on Telegram with your Order ID or product question for priority assistance.',
    bn: 'অর্ডার আইডি বা পণ্য বিষয়ক যেকোনো প্রশ্নে দ্রুত সহায়তার জন্য টেলিগ্রামে @ShoponexaMarketplaceSuport-এ মেসেজ করুন।',
  },
  {
    en: 'Message @ShoponexaMarketplaseSuport on Telegram with your Order ID or product question for priority assistance.',
    bn: 'অর্ডার আইডি বা পণ্য বিষয়ক যেকোনো প্রশ্নে দ্রুত সহায়তার জন্য টেলিগ্রামে @ShoponexaMarketplaceSuport-এ মেসেজ করুন।',
  },
  {
    en: 'SHOPNEXA MERIDIAN STORE bridges curated direct-selling craftsmanship with global marketplace discovery. Direct items ship from verified inventory with localized checkout, while trusted partner items connect you directly to official merchant checkout.',
    bn: 'SHOPNEXA MERIDIAN STORE সরাসরি বিক্রয়ের মানসম্মত পণ্য এবং গ্লোবাল মার্কেটপ্লেসের বিশ্বস্ত পণ্যকে একত্রে যুক্ত করেছে। নিজস্ব পণ্য স্থানীয় চেকআউট ও দ্রুত ডেলিভারিতে পাঠানো হয়, আর পার্টনার পণ্য সরাসরি অফিসিয়াল মার্চেন্ট চেকআউটে নিয়ে যায়।',
  },
  {
    en: 'Orders inside Dhaka arrive within 24–48 hours; nationwide Bangladesh deliveries arrive in 2–5 business days. International express delivery spans 5–12 business days depending on destination.',
    bn: 'ঢাকার ভেতরে ২৪–৪৮ ঘণ্টার মধ্যে এবং সারা বাংলাদেশে ২–৫ কর্মদিবসে ডেলিভারি পৌঁছে যায়। আন্তর্জাতিক এক্সপ্রেস ডেলিভারি গন্তব্যভেদে ৫–১২ কর্মদিবস সময় নেয়।',
  },
  {
    en: 'Unused direct SHOPNEXA MERIDIAN STORE items in original packaging are eligible for return or exchange within 7 days of delivery.',
    bn: 'SHOPNEXA MERIDIAN STORE-এর সরাসরি কেনা অব্যবহৃত পণ্য মূল প্যাকেজিংসহ ডেলিভারির ৭ দিনের মধ্যে রিটার্ন বা এক্সচেঞ্জের যোগ্য।',
  },
  {
    en: 'Verified refunds for bKash, Nagad, and card orders are processed back to the original payment method within 3–7 business days after inspection.',
    bn: 'বিকাশ, নগদ ও কার্ড পেমেন্টের যাচাইকৃত রিফান্ড পণ্য পরিদর্শনের পর ৩–৭ কর্মদিবসের মধ্যে মূল পেমেন্ট মাধ্যমে ফেরত পাঠানো হয়।',
  },
  {
    en: 'Customer addresses, contact numbers, and order records are encrypted in transit and never sold to third parties. Payment PINs and OTPs are never collected by SHOPNEXA MERIDIAN STORE.',
    bn: 'ক্রেতার ঠিকানা, মোবাইল নম্বর ও অর্ডারের তথ্য এনক্রিপ্টেড থাকে এবং কখনোই তৃতীয় পক্ষের কাছে বিক্রি করা হয় না। SHOPNEXA MERIDIAN STORE কখনোই পেমেন্ট পিন বা ওটিপি সংগ্রহ করে না।',
  },
  {
    en: 'Direct SHOPNEXA MERIDIAN STORE purchases are fulfilled under SHOPNEXA MERIDIAN STORE warranty. Partner items redirect to official merchant checkout and are governed by verified partner terms and buyer protection.',
    bn: 'SHOPNEXA MERIDIAN STORE-এর সরাসরি পণ্য SHOPNEXA MERIDIAN STORE ওয়ারেন্টির আওতায় ডেলিভারি হয়। পার্টনার পণ্যগুলো অফিসিয়াল মার্চেন্ট চেকআউটে পাঠায় এবং তাদের নিজস্ব নীতিমালা ও ক্রেতা সুরক্ষা দ্বারা পরিচালিত হয়।',
  },
  {
    en: 'Partner Checkout Notice: Items marked Trusted Partner redirect via verified partner links. SHOPNEXA MERIDIAN STORE may earn a commission at no additional cost to you, while the official partner merchant handles payment, fulfillment, and buyer protection.',
    bn: 'পার্টনার চেকআউট বিজ্ঞপ্তি: বিশ্বস্ত পার্টনার চিহ্নিত পণ্যগুলো যাচাইকৃত পার্টনার লিংকে নিয়ে যায়। আপনার অতিরিক্ত কোনো খরচ ছাড়াই SHOPNEXA MERIDIAN STORE কমিশন পেতে পারে, এবং পেমেন্ট, ডেলিভারি ও ক্রেতা সুরক্ষা অফিসিয়াল পার্টনার মার্চেন্ট পরিচালনা করে।',
  },
  {
    en: 'Partner Checkout Notice: Items marked Affiliate Partner redirect via verified partner links. SHOPNEXA MERIDIAN STORE may earn a commission at no additional cost to you, while the official partner merchant handles payment, fulfillment, and buyer protection.',
    bn: 'পার্টনার চেকআউট বিজ্ঞপ্তি: বিশ্বস্ত পার্টনার চিহ্নিত পণ্যগুলো যাচাইকৃত পার্টনার লিংকে নিয়ে যায়। আপনার অতিরিক্ত কোনো খরচ ছাড়াই SHOPNEXA MERIDIAN STORE কমিশন পেতে পারে, এবং পেমেন্ট, ডেলিভারি ও ক্রেতা সুরক্ষা অফিসিয়াল পার্টনার মার্চেন্ট পরিচালনা করে।',
  },
];

export function translateSiteDefault(
  value: string | undefined,
  enDefault: string,
  bnDefault: string,
  lang: LanguageCode
): string {
  const clean = (value || '').trim().replace(/SHOPNEXA\s+ROBI\s+HUB/gi, 'SHOPNEXA MERIDIAN STORE');
  if (lang === 'bn') {
    if (!clean) return bnDefault;
    if (clean === enDefault.trim()) return bnDefault;
    const match = KNOWN_SITE_DEFAULTS.find((d) => d.en === clean);
    return match ? match.bn : clean;
  }
  if (!clean) return enDefault;
  if (clean === bnDefault.trim()) return enDefault;
  const reverse = KNOWN_SITE_DEFAULTS.find((d) => d.bn === clean);
  return reverse ? reverse.en : clean;
}

const PRODUCT_VERIFY_LABEL_EN: Record<string, string> = {
  db_record: '1. Database Product Save',
  images_accessible: '2. Images & URLs Check',
  country_saved: '3. Country Information Save',
  currency_saved: '4. Currency & Pricing Save',
  sizes_colors_saved: '5. Colors & Sizes Save',
  variants_saved: '6. Variations Save',
  stock_saved: '7. Stock Quantity Save',
  status_valid: '8. Publishing Status Check',
  admin_list: '9. Admin Product List Check',
  public_website: '10. Storefront Visibility & Type Check',
};

const PRODUCT_VERIFY_LABEL_BN: Record<string, string> = {
  db_record: '১. ডাটাবেজে পণ্য সংরক্ষণ',
  images_accessible: '২. ছবির ফাইল ও লিংক যাচাই',
  country_saved: '৩. দেশের তথ্য সংরক্ষণ',
  currency_saved: '৪. কারেন্সি ও দাম সংরক্ষণ',
  sizes_colors_saved: '৫. রঙ ও সাইজ সংরক্ষণ',
  variants_saved: '৬. ভ্যারিয়েশন সংরক্ষণ',
  stock_saved: '৭. স্টক পরিমাণ সংরক্ষণ',
  status_valid: '৮. পাবলিশিং স্ট্যাটাস যাচাই',
  admin_list: '৯. অ্যাডমিন পণ্য তালিকা',
  public_website: '১০. মূল ওয়েবসাইটে প্রদর্শন ও ধরন যাচাই',
};

export function translateProductVerifyLabel(key: string, rawLabel: string, lang: LanguageCode): string {
  if (lang === 'bn') return PRODUCT_VERIFY_LABEL_BN[key] || rawLabel;
  return PRODUCT_VERIFY_LABEL_EN[key] || rawLabel;
}

export function translateProductVerifyDetail(key: string, detail: string, lang: LanguageCode): string {
  const clean = (detail || '').trim();
  if (lang === 'bn') {
    return clean
      .replace(/\s*\(Active\)/g, '')
      .replace(/\s*\(Draft\)/g, '')
      .replace(/\s*\(Out of Stock\)/g, '')
      .replace(/AliExpress/g, 'আলিএক্সপ্রেস')
      .replace(/Buy Now/g, 'এখনই কিনুন')
      .replace(/\bID #/g, 'আইডি #')
      .replace(/\bBDT\b/g, 'বাংলাদেশি টাকা')
      .replace(/\bUSD\b/g, 'মার্কিন ডলার')
      .replace(/\bEUR\b/g, 'ইউরো')
      .replace(/\bGBP\b/g, 'পাউন্ড')
      .replace(/\bINR\b/g, 'রুপি')
      .replace(/\bAED\b/g, 'দিরহাম')
      .replace(/\bSAR\b/g, 'সৌদি রিয়াল')
      .replace(/\bMYR\b/g, 'মালয়েশিয়ান রিঙ্গিত')
      .replace(/\bSGD\b/g, 'সিঙ্গাপুর ডলার')
      .replace(/\bCAD\b/g, 'কানাডিয়ান ডলার')
      .replace(/\bAUD\b/g, 'অস্ট্রেলিয়ান ডলার')
      .replace(/\bSHOPNEXA নিজস্ব পণ্য/g, 'SHOPNEXA MERIDIAN STORE নিজস্ব পণ্য');
  }
  switch (key) {
    case 'db_record':
      return clean
        .replace('ID #', 'ID #')
        .replace('সফলভাবে সংরক্ষিত', 'saved successfully');
    case 'images_accessible':
      return clean
        .replace('কোনো ছবি যোগ করা হয়নি (ঐচ্ছিক)', 'No image added (optional)')
        .replace(/টি ছবি সার্ভারে সঠিকভাবে পাওয়া গেছে/, ' image(s) verified on server')
        .replace('অকার্যকর ছবি:', 'Broken images:');
    case 'country_saved':
      return clean
        .replace('দেশ নির্ধারিত নয় (ঐচ্ছিক)', 'Country not set (optional)')
        .replace('দেশ:', 'Country:');
    case 'currency_saved':
      return clean.replace('কারেন্সি:', 'Currency:').replace('বিক্রয় মূল্য:', 'Sale Price:');
    case 'sizes_colors_saved':
      return clean
        .replace('টি রঙ,', ' colors,')
        .replace('টি সাইজ সংরক্ষিত', ' sizes saved');
    case 'variants_saved':
      return clean
        .replace('টি কাস্টম ভ্যারিয়েশন · মোট ভ্যারিয়েন্ট:', ' custom variations · Total variants:');
    case 'stock_saved':
      return clean.replace('মোট স্টক:', 'Total Stock:').replace('পিস', 'pcs');
    case 'status_valid':
      return clean
        .replace('স্ট্যাটাস:', 'Status:')
        .replace('সক্রিয় (Active)', 'Active')
        .replace('খসড়া (Draft)', 'Draft')
        .replace('স্টক শেষ (Out of Stock)', 'Out of Stock');
    case 'admin_list':
      return clean
        .replace('অ্যাডমিন তালিকায় পণ্যটি দৃশ্যমান', 'Visible in admin product list')
        .replace('অ্যাডমিন তালিকায় পাওয়া যায়নি', 'Not found in admin list');
    case 'public_website':
      return clean
        .replace('ড্রাফট হিসেবে সংরক্ষিত (পাবলিক পেজে লুকানো)', 'Saved as draft (hidden on storefront)')
        .replace(
          'AliExpress অ্যাফিলিয়েট পণ্য হিসেবে মূল পেজে প্রকাশিত (Buy Now সরাসরি AliExpress-এ পাঠাবে)',
          'Published as Trusted Partner product (Buy Now redirects to partner store)'
        )
        .replace(
          'বিশ্বস্ত পার্টনার পণ্য হিসেবে মূল পেজে প্রকাশিত (Buy Now সরাসরি পার্টনার স্টোরে পাঠাবে)',
          'Published as Trusted Partner product (Buy Now redirects to partner store)'
        )
        .replace('অ্যাফিলিয়েট লিংক অনুপস্থিত বা অকার্যকর!', 'Trusted Partner link missing or invalid!')
        .replace('বিশ্বস্ত পার্টনার লিংক অনুপস্থিত বা অকার্যকর!', 'Trusted Partner link missing or invalid!')
        .replace(
          /(?:SHOPNEXA(?: ROBI HUB)?|SHOPNEXA MERIDIAN STORE) নিজস্ব পণ্য হিসেবে মূল পেজে প্রকাশিত \(সরাসরি চেকআউট সক্রিয়\)/i,
          'Published as SHOPNEXA MERIDIAN STORE direct product (direct checkout active)'
        )
        .replace('মূল ওয়েবসাইটের তালিকায় পাওয়া যায়নি', 'Not visible on public storefront');
    default:
      return clean;
  }
}

const EXACT_API_EN_TO_BN: Record<string, string> = {
  'Unauthorized': 'অনুমতি নেই। অনুগ্রহ করে আবার সাইন ইন করুন।',
  'Admin authorization required': 'অ্যাডমিন অনুমোদন প্রয়োজন।',
  'Incorrect administrator username. Only authorized administrators may sign in.': 'ভুল অ্যাডমিন ইউজারনেম দেওয়া হয়েছে। কেবল অনুমোদিত অ্যাডমিনই প্রবেশ করতে পারবেন।',
  'Authentication step expired. Please start from Step 1.': 'লগইন ধাপের সময়সীমা শেষ হয়েছে। অনুগ্রহ করে ধাপ ১ থেকে আবার শুরু করুন।',
  'Verification session expired. Please start again.': 'যাচাইকরণ সেশনের সময়সীমা শেষ হয়েছে। অনুগ্রহ করে আবার শুরু করুন।',
  'Verification session expired. Please sign in again.': 'যাচাইকরণ সেশনের সময়সীমা শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।',
  'Gmail verification session expired. Please sign in again.': 'জিমেইল যাচাইকরণ সেশনের সময়সীমা শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।',
  'Recovery session expired. Please sign in again.': 'রিকভারি সেশনের সময়সীমা শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।',
  'Session expired. Please start again from Step 1.': 'সেশনের সময়সীমা শেষ হয়েছে। অনুগ্রহ করে ধাপ ১ থেকে আবার শুরু করুন।',
  'Access Blocked: This Gmail address has been permanently blocked for unauthorized admin access.': 'প্রবেশ নিষিদ্ধ: অননুমোদিত প্রবেশ চেষ্টার কারণে এই জিমেইল ঠিকানা স্থায়ীভাবে ব্লক করা হয়েছে।',
  'Incorrect Gmail address! This Gmail does not match the registered admin account and has been blocked.': 'ভুল জিমেইল ঠিকানা! এটি নিবন্ধিত অ্যাডমিন জিমেইলের সাথে মেলেনি এবং নিরাপত্তার জন্য ব্লক করা হয়েছে।',
  'Please enter the 6-digit Gmail verification code.': 'অনুগ্রহ করে ৬-সংখ্যার জিমেইল ভেরিফিকেশন কোডটি লিখুন।',
  'Registered Gmail mismatch. Please restart login.': 'নিবন্ধিত জিমেইল মেলেনি। অনুগ্রহ করে আবার লগইন শুরু করুন।',
  'Maximum code resend limit reached for this session. Restart login to try again.': 'এই সেশনে পুনরায় কোড পাঠানোর সর্বোচ্চ সীমা শেষ হয়েছে। অনুগ্রহ করে আবার লগইন শুরু করুন।',
  'Brevo / Gmail verification email service is not configured yet.': 'ব্রেভো জিমেইল ভেরিফিকেশন ইমেইল সেবা এখনো যুক্ত করা হয়নি।',
  'Could not send Gmail verification code.': 'জিমেইলে ভেরিফিকেশন কোড পাঠানো যায়নি।',
  'Please enter your Step 4 Secret Passcode.': 'অনুগ্রহ করে ধাপ ৪-এর গোপন পাসকোডটি লিখুন।',
  'Please enter a valid recovery code.': 'অনুগ্রহ করে একটি সঠিক রিকভারি কোড লিখুন।',
  'Gmail verification or recovery codes are already configured. Use those to sign in.': 'জিমেইল যাচাইকরণ অথবা রিকভারি কোড আগে থেকেই চালু আছে। অনুগ্রহ করে সেগুলো দিয়ে প্রবেশ করুন।',
  'Administrator password confirmation is incorrect.': 'নিশ্চিতকরণ অ্যাডমিন পাসওয়ার্ডটি সঠিক নয়।',
  'Full name and mobile number are required.': 'পুরো নাম এবং মোবাইল নম্বর দেওয়া আবশ্যক।',
  'Customer name and mobile number are required.': 'ক্রেতার নাম এবং মোবাইল নম্বর দেওয়া আবশ্যক।',
  'Customer name, email, and mobile number are required.': 'ক্রেতার নাম, ইমেইল এবং মোবাইল নম্বর দেওয়া আবশ্যক।',
  'District and Postal Code are required for Bangladesh delivery.': 'বাংলাদেশে ডেলিভারির জন্য জেলা ও পোস্টাল কোড দেওয়া আবশ্যক।',
  'Select bKash, Nagad, or Cash on Delivery for Bangladesh orders.': 'বাংলাদেশি অর্ডারের জন্য বিকাশ, নগদ অথবা ক্যাশ অন ডেলিভারি নির্বাচন করুন।',
  'City, street address, and postal/ZIP code are required.': 'শহর, রাস্তার ঠিকানা এবং পোস্টাল কোড দেওয়া আবশ্যক।',
  'Please enter your bKash Transaction ID (TrxID). Never enter your PIN or OTP.': 'দয়া করে আপনার বিকাশ ট্রানজেকশন আইডি লিখুন। কখনোই পিন বা ওটিপি দেবেন না।',
  'Please enter your Nagad Transaction ID (TrxID). Never enter your PIN or OTP.': 'দয়া করে আপনার নগদ ট্রানজেকশন আইডি লিখুন। কখনোই পিন বা ওটিপি দেবেন না।',
  'Selected payment method is currently disabled.': 'নির্বাচিত পেমেন্ট মাধ্যমটি বর্তমানে বন্ধ রয়েছে।',
  'Unable to place order': 'অর্ডারটি সম্পন্ন করা যায়নি।',
  'Your cart is empty.': 'আপনার শপিং ব্যাগ খালি।',
  'Order not found': 'অর্ডারটি খুঁজে পাওয়া যায়নি।',
  'Order not found.': 'অর্ডারটি খুঁজে পাওয়া যায়নি।',
  'No order found matching that Order ID.': 'এই অর্ডার আইডির কোনো অর্ডার খুঁজে পাওয়া যায়নি।',
  'Address not found': 'ঠিকানাটি খুঁজে পাওয়া যায়নি।',
  'Coupon code is invalid or inactive.': 'কুপন কোডটি সঠিক নয় অথবা সক্রিয় নেই।',
  'This coupon has expired.': 'এই কুপনের মেয়াদ শেষ হয়ে গেছে।',
  'Coupon usage limit reached.': 'এই কুপন ব্যবহারের সীমা শেষ হয়ে গেছে।',
  'Coupon code is required.': 'কুপন কোড দেওয়া আবশ্যক।',
  'Please enter a valid email address.': 'দয়া করে একটি সঠিক ইমেইল ঠিকানা লিখুন।',
  'Subscribed to SHOPNEXA MERIDIAN STORE releases and private offers.': 'SHOPNEXA MERIDIAN STORE-এর নতুন সংগ্রহ ও বিশেষ অফার আপডেটে যুক্ত হয়েছেন।',
  'Category name is required.': 'ক্যাটাগরির নাম দেওয়া আবশ্যক।',
  'Cannot delete a category that currently holds products.': 'যে ক্যাটাগরিতে পণ্য রয়েছে সেটি মুছে ফেলা যাবে না।',
  'Valid product IDs and status are required.': 'সঠিক পণ্য তালিকা ও অবস্থা নির্বাচন করা আবশ্যক।',
  'Select at least one product to delete.': 'মুছে ফেলার জন্য অন্তত একটি পণ্য নির্বাচন করুন।',
  'Current administrator password is incorrect.': 'বর্তমান অ্যাডমিন পাসওয়ার্ড সঠিক নয়।',
  'Current admin password is incorrect.': 'বর্তমান অ্যাডমিন পাসওয়ার্ড সঠিক নয়।',
  'Invalid login verification mode.': 'লগইন যাচাইকরণ পদ্ধতিটি সঠিক নয়।',
  'Please save your Brevo API Key and Verified Sender Gmail first before enabling Gmail OTP.': 'জিমেইল ওটিপি চালু করার আগে প্রথমে ব্রেভো এপিআই কী ও যাচাইকৃত প্রেরক জিমেইল সংরক্ষণ করুন।',
  'Secret Passcode must be at least 4 characters.': 'গোপন পাসকোড কমপক্ষে ৪ অক্ষরের হতে হবে।',
  'Please enter a Step 4 Secret Passcode (at least 4 characters).': 'ধাপ ৪-এর জন্য কমপক্ষে ৪ অক্ষরের একটি গোপন পাসকোড লিখুন।',
  'Please enter the verified sender Gmail/email from your Brevo account.': 'আপনার ব্রেভো অ্যাকাউন্টের যাচাইকৃত প্রেরক জিমেইল লিখুন।',
  'Please enter your Brevo API Key (starts with xkeysib-).': 'আপনার ব্রেভো এপিআই কী লিখুন।',
  'Please enter a valid sender Gmail / email address.': 'দয়া করে একটি সঠিক প্রেরক জিমেইল ঠিকানা লিখুন।',
  'Invalid SMTP port.': 'ইমেইল সার্ভার পোর্ট সঠিক নয়।',
  'Please enter your Gmail App Password (16 characters).': '১৬ অক্ষরের জিমেইল অ্যাপ পাসওয়ার্ড লিখুন।',
  'Please enter a valid Gmail address to send a test email.': 'টেস্ট ইমেইল পাঠাতে একটি সঠিক জিমেইল ঠিকানা লিখুন।',
  'Test email delivery failed.': 'টেস্ট ইমেইল পাঠানো যায়নি।',
  'New password must be at least 6 characters.': 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
  'Please enter a valid Gmail address.': 'দয়া করে একটি সঠিক জিমেইল ঠিকানা লিখুন।',
  'Invalid credentials.': 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।',
  'Invalid email or password': 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।',
  'An account with this email already exists.': 'এই ইমেইল দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা আছে।',
  'Name, email, and a 6+ character password are required.': 'নাম, ইমেইল এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দেওয়া আবশ্যক।',
  'This customer account has been suspended.': 'এই ক্রেতা অ্যাকাউন্টটি সাময়িকভাবে স্থগিত করা হয়েছে।',
  'Invalid recovery key': 'রিকভারি কোডটি সঠিক নয়।',
  'Verification code expired. Please sign in again.': 'যাচাইকরণ কোডের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার সাইন ইন করুন।',
  'Invalid or expired code': 'কোডটি ভুল অথবা মেয়াদ শেষ হয়ে গেছে।',
  'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID must be set in server environment Secrets.': 'টেলিগ্রাম সতর্কতা চালু করতে সার্ভারে টেলিগ্রাম বট টোকেন ও চ্যাট আইডি যুক্ত করতে হবে।',
  'Gateway reference verified via SHOPNEXA MERIDIAN STORE sandbox rules.': 'পেমেন্ট রেফারেন্স যাচাইকৃত হয়েছে।',
  'Cash on Delivery scheduled. Pay upon arrival.': 'ক্যাশ অন ডেলিভারি নির্ধারিত হয়েছে। পণ্য হাতে পেয়ে পরিশোধ করুন।',
  'Order recorded with pending manual verification.': 'অর্ডারটি সংরক্ষিত হয়েছে এবং পেমেন্ট যাচাইয়ের অপেক্ষায় আছে।',
  'Product, author name, and review comment or question are required.': 'পণ্য, আপনার নাম এবং রিভিউ বা প্রশ্ন লেখা আবশ্যক।',
};

const EXACT_API_BN_TO_EN: Record<string, string> = {
  'পণ্যের নাম দেওয়া আবশ্যক।': 'Product name is required.',
  'অনুগ্রহ করে "পণ্যের নাম" ঘরে পণ্যের স্পষ্ট নাম লিখুন।': 'Please enter a clear product name.',
  'সঠিক ক্যাটাগরি নির্বাচন করা হয়নি।': 'Invalid category selected.',
  'তালিকা থেকে একটি বৈধ ক্যাটাগরি নির্বাচন করুন।': 'Select a valid category from the list.',
  'নির্বাচিত ক্যাটাগরিটি ডাটাবেজে পাওয়া যায়নি।': 'Selected category was not found in the database.',
  'অনুগ্রহ করে পেজটি রিলোড করে বিদ্যমান ক্যাটাগরি থেকে একটি বাছাই করুন।': 'Please reload the page and select an existing category.',
  'কারেন্সি হিসেবে BDT (৳) অথবা USD ($) নির্বাচন করুন।': 'Please choose BDT or USD as the currency.',
  'দামের ঘরে সঠিক সংখ্যা দেওয়া হয়নি।': 'Invalid number entered in price field.',
  'দামের ঘরে শুধু সংখ্যা লিখুন (যেমন: 1081 বা ১০৮১), কোনো অক্ষর লিখবেন না।': 'Enter numbers only in price fields (e.g. 1081), without text.',
  'পণ্যের দাম ঋণাত্মক হতে পারবে না।': 'Product price cannot be negative.',
  '০ বা তার বেশি বৈধ মূল্য লিখুন।': 'Enter 0 or a positive valid price.',
  'পণ্য মূল পেজে প্রকাশ করতে হলে বিক্রয় মূল্য ০-এর বেশি হতে হবে।': 'Selling price must be greater than 0 to publish on the storefront.',
  'বিক্রয় মূল্য / সেল প্রাইজ দিন অথবা পণ্যটি খসড়া (Draft) হিসেবে সেভ করুন।': 'Enter a selling/sale price or save the product as Draft.',
  'অ্যাফিলিয়েট পণ্যের জন্য সঠিক পার্টনার লিংক (http:// বা https://) প্রয়োজন।': 'Trusted Partner product requires a valid partner URL starting with http:// or https://.',
  'বিশ্বস্ত পণ্যের জন্য সঠিক পার্টনার লিংক (http:// বা https://) প্রয়োজন।': 'Trusted Partner product requires a valid partner URL starting with http:// or https://.',
  'সম্পূর্ণ সঠিক লিংক দিন, যেমন: https://...': 'Enter a complete valid URL starting with https://...',
  'ছবিটি ডিভাইস থেকে আপলোড করুন অথবা সঠিক https:// বা /uploads/ লিংক ব্যবহার করুন।': 'Upload the image from your device or use a valid https:// or /uploads/ URL.',
  'ভিডিওর লিংকটি বৈধ নয়।': 'Video URL is invalid.',
  'সঠিক MP4/WebM ভিডিও আপলোড করুন বা বৈধ https:// লিংক দিন।': 'Upload a valid MP4/WebM video or enter a valid https:// link.',
  'স্টকের পরিমাণ ০ বা তার বেশি হতে হবে।': 'Stock quantity must be 0 or more.',
  'সঠিক স্টক সংখ্যা লিখুন (যেমন: 20 বা ২০) অথবা খালি রাখুন।': 'Enter a valid stock number or leave it blank.',
  'যোগ করা প্রতিটি রঙের নাম দিতে হবে।': 'Every added color must have a name.',
  'খালি রঙের ঘরের নাম লিখুন অথবা অপ্রয়োজনীয় রঙটি মুছে দিন।': 'Enter a name for blank colors or delete unused rows.',
  'যোগ করা প্রতিটি সাইজের নাম/নম্বর দিতে হবে।': 'Every added size must have a label or number.',
  'খালি সাইজের ঘর পূরণ করুন অথবা মুছে দিন।': 'Fill in blank size fields or remove them.',
  'পণ্যটি সেভ হওয়ার পর ডাটাবেজ থেকে নিশ্চিত করা যায়নি।': 'Product saved, but could not be verified from the database.',
  'এই প্রোডাক্ট কোডটি আগে থেকেই বিদ্যমান।': 'This product code already exists.',
  'প্রোডাক্ট কোড খালি রাখুন অথবা নতুন একটি কোড লিখুন।': 'Leave the product code blank or enter a unique code.',
  'প্রোডাক্ট কোড ঘরটি খালি রাখুন অথবা নতুন একটি কোড দিন।': 'Leave the product code field blank or enter a new code.',
  'ডাটাবেজে পণ্য সংরক্ষণ করা যায়নি।': 'Could not save the product in the database.',
  'সংশোধন করার জন্য পণ্যটি পাওয়া যায়নি।': 'Product to edit was not found.',
  'আপডেট করার পর পণ্যটি পাওয়া যায়নি।': 'Product not found after update.',
  'পণ্যটি আপডেট করা যায়নি।': 'Could not update the product.',
  'অনেকগুলো পণ্যের স্ট্যাটাস একসাথে আপডেট করা যায়নি।': 'Could not bulk-update product statuses.',
  'নির্বাচিত পণ্যগুলো মুছে ফেলা যায়নি।': 'Could not delete the selected products.',
  'সব পণ্য মুছে ফেলা যায়নি।': 'Could not delete all products.',
  'মুছে ফেলার জন্য পণ্যটি পাওয়া যায়নি।': 'Product to delete was not found.',
  'এই পণ্যটি ইতিমধ্যে ক্রেতার অর্ডারে যুক্ত থাকায় স্থায়ীভাবে মুছে ফেলা যাবে না।': 'This product cannot be permanently deleted because it is linked to customer orders.',
  'পণ্যটি মুছে ফেলার বদলে এডিট করে স্ট্যাটাস "খসড়া (Draft)" করে দিন — তাহলে ওয়েবসাইট থেকে লুকানো থাকবে।': 'Instead of deleting, edit the product and change its status to Draft to hide it from the storefront.',
  'সার্ভারের ফাইল স্টোরেজ ফোল্ডারে ছবি সংরক্ষণের অনুমতি নেই।': 'The server storage folder does not have write permission.',
  'সার্ভারের uploads ফোল্ডারের write permission পরীক্ষা করুন বা কিছুক্ষণ পর আবার চেষ্টা করুন।': 'Check write permissions on the server uploads folder or try again shortly.',
  'ছবির ফাইলের সাইজ ২০ MB-এর চেয়ে বেশি।': 'File size exceeds 20 MB.',
  'দয়া করে ২০ MB-এর কম সাইজের ছবি (JPG, PNG বা WEBP) আপলোড করুন।': 'Please upload an image under 20 MB (JPG, PNG, or WEBP).',
  'সঠিক ছবি বা ভিডিও ফাইল বেছে নিয়ে আবার চেষ্টা করুন।': 'Choose a valid image or video file and try again.',
  'এই ফাইল ফরম্যাটটি সাপোর্টেড নয়।': 'This file format is not supported.',
  'শুধুমাত্র JPG, PNG, WEBP, GIF ছবি অথবা MP4/WebM ভিডিও আপলোড করুন।': 'Only JPG, PNG, WEBP, GIF images or MP4/WebM videos are supported.',
  'ফাইলটি সঠিক ফরম্যাটে আছে কিনা যাচাই করে আবার চেষ্টা করুন।': 'Verify the file format and try again.',
  'কোনো বৈধ ছবি বা মিডিয়া ফাইল পাওয়া যায়নি।': 'No valid image or media file was found.',
  'দয়া করে আপনার ডিভাইস থেকে একটি ছবি বাছাই করুন।': 'Please select an image from your device.',
  'ছবিটি সার্ভারে সঠিকভাবে সেভ হয়নি।': 'The file could not be saved properly on the server.',
  'অনুগ্রহ করে আবার ছবিটি আপলোড করুন।': 'Please upload the image again.',
  'নিজস্ব পণ্য মূল পেজে চালু করতে অন্তত ১টি স্টক সংখ্যা লিখতে হবে।': 'Active own products require at least 1 unit in stock.',
  'মোট স্টক সংখ্যা ঘরে ১ বা তার বেশি লিখুন, অথবা রঙ/সাইজ/ভ্যারিয়েশনে স্টক দিন, অথবা স্ট্যাটাস "খসড়া" করুন।': 'Enter 1 or more in Total Stock, add stock to colors/sizes/variations, or set Status to Draft.',
};

export function translateApiMessage(raw: string | undefined | null, lang: LanguageCode): string {
  const clean = (raw || '').trim();
  if (!clean) return '';

  if (lang === 'bn') {
    if (EXACT_API_EN_TO_BN[clean]) return EXACT_API_EN_TO_BN[clean];
    // Clean any mixed English inside server Bengali strings
    if (/[\u0980-\u09FF]/.test(clean)) {
      return clean
        .replace(/BDT \(৳\)/g, 'বাংলাদেশি টাকা (৳)')
        .replace(/USD \(\$\)/g, 'মার্কিন ডলার ($)')
        .replace(/খসড়া \(Draft\)/g, 'খসড়া')
        .replace(/সক্রিয় \(Active\)/g, 'সক্রিয়')
        .replace(/http:\/\/ বা https:\/\//g, 'সঠিক ওয়েব লিংক')
        .replace(/https:\/\/ অথবা \/uploads\//g, 'সঠিক ছবির ওয়েব ঠিকানা')
        .replace(/https:\/\/ বা \/uploads\//g, 'সঠিক ছবির ওয়েব ঠিকানা')
        .replace(/https:\/\/\.\.\./g, 'সঠিক ওয়েব লিংক')
        .replace(/https:\/\//g, 'সঠিক ওয়েব লিংক ')
        .replace(/MP4\/WebM/g, 'এমপি৪/ওয়েবএম')
        .replace(/JPG, PNG, WEBP, GIF/g, 'জেপিজি, পিএনজি, ওয়েবপি, জিআইএফ')
        .replace(/JPG, PNG বা WEBP/g, 'জেপিজি, পিএনজি বা ওয়েবপি')
        .replace(/\b20 MB\b|২০ MB/g, '২০ মেগাবাইট')
        .replace(/write permission/gi, 'রাইট পারমিশন')
        .replace(/\buploads\b/gi, 'আপলোড')
        .replace(/\(যেমন: 1081 বা ১০৮১\)/g, '(যেমন: ১০৮১)')
        .replace(/\(যেমন: 20 বা ২০\)/g, '(যেমন: ২০)');
    }
    const waitMatch = clean.match(/^Please wait (\d+)s before requesting another code\.$/);
    if (waitMatch) {
      return `নতুন কোড চাওয়ার আগে দয়া করে ${waitMatch[1]} সেকেন্ড অপেক্ষা করুন।`;
    }
    const minOrderMatch = clean.match(/^Minimum order value of \$([\d.]+) required\.$/);
    if (minOrderMatch) {
      return `এই কুপন ব্যবহারের জন্য কমপক্ষে $${minOrderMatch[1]} মূল্যের অর্ডার হতে হবে।`;
    }
    const stockMatch = clean.match(/^Insufficient stock for (.+)\. Available: (\d+)$/);
    if (stockMatch) {
      return `${stockMatch[1]} পণ্যের পর্যাপ্ত স্টক নেই। বর্তমানে আছে: ${stockMatch[2]}টি।`;
    }
    const affiliateCheckoutMatch = clean.match(/^(.+) is (?:an affiliate|a trusted) partner product/);
    if (affiliateCheckoutMatch) {
      return `${affiliateCheckoutMatch[1]} একটি বিশ্বস্ত পার্টনার পণ্য; এটি SHOPNEXA MERIDIAN STORE সরাসরি চেকআউটে অর্ডার করা যাবে না।`;
    }
    const invalidUrlMatch = clean.match(/^Invalid URL provided for (.+)$/);
    if (invalidUrlMatch) {
      return `প্রদত্ত ওয়েব লিংকটি সঠিক নয়।`;
    }
    const orderPlacedMatch = clean.match(/^Order (SNX-[A-Z0-9-]+) Placed$/i);
    if (orderPlacedMatch) {
      return `অর্ডার ${orderPlacedMatch[1]} সম্পন্ন হয়েছে`;
    }
    const orderUpdatedMatch = clean.match(/^Order (SNX-[A-Z0-9-]+) Updated$/i);
    if (orderUpdatedMatch) {
      return `অর্ডার ${orderUpdatedMatch[1]} আপডেট হয়েছে`;
    }
    const welcomeMatch = clean.match(/^Welcome to SHOPNEXA MERIDIAN STORE$/i);
    if (welcomeMatch) {
      return 'SHOPNEXA MERIDIAN STORE-এ স্বাগতম';
    }
    const statusChangedMatch = clean.match(/^Status changed to ([^·]+)(?:\s*·\s*Tracking:\s*(.+))?\.$/);
    if (statusChangedMatch) {
      const st = translateOrderStatus(statusChangedMatch[1].trim(), 'bn');
      const trk = statusChangedMatch[2]?.trim();
      return trk ? `অর্ডারের অবস্থা: ${st} · ট্র্যাকিং নম্বর: ${trk}` : `অর্ডারের অবস্থা: ${st}`;
    }
    const thankOrderMatch = clean.match(/^Thank you (.+?)\. Your order total is \$([\d.]+) via (.+)\.$/);
    if (thankOrderMatch) {
      return `ধন্যবাদ ${thankOrderMatch[1]}। আপনার মোট অর্ডার মূল্য $${thankOrderMatch[2]} (${translatePaymentGatewayName(thankOrderMatch[3], thankOrderMatch[3], 'bn')})।`;
    }
    if (/Your private dashboard, wishlist, order tracking, and multi-currency experience is ready\./.test(clean)) {
      return 'আপনার অ্যাকাউন্ট, উইশলিস্ট এবং অর্ডার ট্র্যাকিং সুবিধা এখন ব্যবহারের জন্য প্রস্তুত।';
    }
    return clean;
  }

  // English mode: ensure zero Bengali server messages leak
  if (EXACT_API_BN_TO_EN[clean]) return EXACT_API_BN_TO_EN[clean];
  const dupCodeMatch = clean.match(/^প্রোডাক্ট কোড "(.+?)" আগে থেকেই ব্যবহৃত হয়েছে।$/);
  if (dupCodeMatch) {
    return `Product code "${dupCodeMatch[1]}" is already in use.`;
  }
  const unsupportedCurMatch = clean.match(/^অসমর্থিত কারেন্সি \((.+?)\)।$/);
  if (unsupportedCurMatch) {
    return `Unsupported currency (${unsupportedCurMatch[1]}).`;
  }
  const badImageMatch = clean.match(/^ছবির লিংকটি বৈধ নয়:\s*(.+)$/);
  if (badImageMatch) {
    return `Invalid image URL: ${badImageMatch[1]}`;
  }
  const uploadFailedMatch = clean.match(/^ফাইল আপলোড ব্যর্থ হয়েছে:\s*(.+)$/);
  if (uploadFailedMatch) {
    return `File upload failed: ${uploadFailedMatch[1]}`;
  }
  return clean;
}

export function formatDetailedAddress(addr: Partial<CustomerAddress> | null | undefined, lang: LanguageCode): string {
  if (!addr) return '';
  const parts = [
    addr.house_number ? (lang === 'bn' ? `বাড়ি: ${addr.house_number}` : `House ${addr.house_number}`) : '',
    addr.floor_number ? (lang === 'bn' ? `তলা: ${addr.floor_number}` : `Floor ${addr.floor_number}`) : '',
    addr.apartment_number ? (lang === 'bn' ? `ফ্ল্যাট: ${addr.apartment_number}` : `Apt ${addr.apartment_number}`) : '',
    addr.road_number ? (lang === 'bn' ? `রোড: ${addr.road_number}` : `Road ${addr.road_number}`) : '',
    addr.street_address || '',
    addr.area || '',
    addr.village ? (lang === 'bn' ? `গ্রাম/মহল্লা: ${addr.village}` : `Village: ${addr.village}`) : '',
    addr.post_office ? (lang === 'bn' ? `ডাকঘর: ${addr.post_office}` : `Post Office: ${addr.post_office}`) : '',
    addr.union_name ? (lang === 'bn' ? `ইউনিয়ন: ${addr.union_name}` : `Union: ${addr.union_name}`) : '',
    addr.municipality ? (lang === 'bn' ? `পৌরসভা: ${addr.municipality}` : addr.municipality) : '',
    addr.thana ? (lang === 'bn' ? `থানা: ${addr.thana}` : `Thana: ${addr.thana}`) : '',
    addr.upazila ? (lang === 'bn' ? `উপজেলা: ${addr.upazila}` : `Upazila: ${addr.upazila}`) : '',
    addr.district ? (lang === 'bn' ? `জেলা: ${translateDistrict(addr.district, 'bn')}` : translateDistrict(addr.district, lang)) : '',
    addr.division ? translateDivision(addr.division, lang) : '',
    addr.city && addr.city !== addr.district ? addr.city : '',
    addr.state_province || '',
    addr.postal_code ? (lang === 'bn' ? `পোস্ট কোড: ${addr.postal_code}` : addr.postal_code) : '',
    addr.country ? translateCountry(addr.country, lang) : '',
  ].filter(Boolean);
  return parts.join(', ');
}

export const TRANSLATIONS: Record<LanguageCode, Record<string, string>> = {
  en: {
    tagline: 'THE FUTURE OF SHOPPING',
    globalMessage: 'A Global Shopping Destination — Direct Vault Editions & Verified Partner Finds',
    menuHome: 'HOME',
    menuShop: 'SHOP',
    menuCategories: 'CATEGORIES',
    searchPlaceholder: 'Search products, brands, SKUs...',
    account: 'Account',
    wishlist: 'Wishlist',
    cart: 'Cart',
    trackOrder: 'Track Order',
    admin: 'Admin',
    viewDetails: 'View Details',
    addToCart: 'Add to Cart',
    buyNowDirect: 'Buy Now — Direct Checkout',
    buyOnAliExpress: 'BUY NOW',
    ownProductLabel: 'SHOPNEXA MERIDIAN STORE Direct',
    affiliateProductLabel: 'Trusted Partner',
    featuredProducts: 'Featured Products',
    newArrivals: 'New Arrivals',
    trendingProducts: 'Trending Products',
    bestSellers: 'Best Sellers',
    specialOffers: 'Special Offers',
    allProducts: 'All Products',
    latestUploads: 'Latest Uploads',
    ownProducts: 'Own Products',
    affiliateProducts: 'Trusted Products',
    discountProducts: 'Discount Products',
    newCollections: 'New Collections',
    featuredCollections: 'Featured Collections',
    recommendedProducts: 'Recommended For You',
    customerReviews: 'Verified Customer Reviews',
    shoppingBenefits: 'Why Shop With SHOPNEXA MERIDIAN STORE',
    newsletterTitle: 'Join the SHOPNEXA MERIDIAN STORE Private List',
    newsletterSubtitle: 'Receive curated collection launches, direct vault releases, and seasonal offers.',
    subscribe: 'Subscribe',
    telegramSupport: 'Telegram Support',
  },
  bn: {
    tagline: 'কেনাকাটার ভবিষ্যৎ',
    globalMessage: 'বিশ্বব্যাপী শপিং গন্তব্য — সরাসরি কালেকশন এবং বিশ্বস্ত পার্টনার পণ্য',
    menuHome: 'হোম',
    menuShop: 'শপ',
    menuCategories: 'ক্যাটাগরি',
    searchPlaceholder: 'পণ্য, ব্র্যান্ড বা পণ্য কোড দিয়ে খুঁজুন...',
    account: 'অ্যাকাউন্ট',
    wishlist: 'উইশলিস্ট',
    cart: 'কার্ট',
    trackOrder: 'অর্ডার ট্র্যাক',
    admin: 'অ্যাডমিন',
    viewDetails: 'বিস্তারিত দেখুন',
    addToCart: 'কার্টে যোগ করুন',
    buyNowDirect: 'এখনই কিনুন — সরাসরি চেকআউট',
    buyOnAliExpress: 'এখনই কিনুন',
    ownProductLabel: 'SHOPNEXA MERIDIAN STORE সরাসরি পণ্য',
    affiliateProductLabel: 'বিশ্বস্ত পার্টনার',
    featuredProducts: 'ফিচার্ড পণ্য',
    newArrivals: 'নতুন আগমন',
    trendingProducts: 'ট্রেন্ডিং পণ্য',
    bestSellers: 'সেরা বিক্রিত',
    specialOffers: 'বিশেষ অফার',
    allProducts: 'সকল পণ্য',
    latestUploads: 'সর্বশেষ আপলোড',
    ownProducts: 'নিজস্ব পণ্য',
    affiliateProducts: 'বিশ্বস্ত পণ্য',
    discountProducts: 'ডিসকাউন্ট পণ্য',
    newCollections: 'নতুন সংগ্রহ',
    featuredCollections: 'বিশেষ সংগ্রহ',
    recommendedProducts: 'আপনার জন্য প্রস্তাবিত',
    customerReviews: 'ক্রেতাদের যাচাইকৃত রিভিউ',
    shoppingBenefits: 'কেন SHOPNEXA MERIDIAN STORE থেকে কিনবেন',
    newsletterTitle: 'SHOPNEXA MERIDIAN STORE নিউজলেটারে যুক্ত হন',
    newsletterSubtitle: 'নতুন কালেকশন, সরাসরি রিলিজ এবং মৌসুমি অফার সবার আগে জানতে ইমেইল যুক্ত করুন।',
    subscribe: 'সাবস্ক্রাইব',
    telegramSupport: 'টেলিগ্রাম সাপোর্ট',
  },
  ar: {
    tagline: 'مستقبل التسوق',
    globalMessage: 'وجهة تسوق عالمية — إصدارات مباشرة وشركاء موثوقون',
    menuHome: 'الرئيسية',
    menuShop: 'المتجر',
    menuCategories: 'الفئات',
    searchPlaceholder: 'ابحث عن المنتجات أو العلامات التجارية...',
    account: 'الحساب',
    wishlist: 'المفضلة',
    cart: 'السلة',
    trackOrder: 'تتبع الطلب',
    admin: 'الإدارة',
    viewDetails: 'عرض التفاصيل',
    addToCart: 'أضف إلى السلة',
    buyNowDirect: 'اشترِ الآن — الدفع المباشر',
    buyOnAliExpress: 'اشترِ الآن',
    ownProductLabel: 'SHOPNEXA MERIDIAN STORE مباشر',
    affiliateProductLabel: 'شريك موثوق',
    featuredProducts: 'منتجات مميزة',
    newArrivals: 'وصل حديثاً',
    trendingProducts: 'الأكثر رواجاً',
    bestSellers: 'الأكثر مبيعاً',
    specialOffers: 'عروض خاصة',
    allProducts: 'جميع المنتجات',
    latestUploads: 'أحدث المنتجات',
    ownProducts: 'منتجاتنا المباشرة',
    affiliateProducts: 'منتجات الشركاء',
    discountProducts: 'منتجات مخفضة',
    newCollections: 'تشكيلات جديدة',
    featuredCollections: 'تشكيلات مختارة',
    recommendedProducts: 'مقترحة لك',
    customerReviews: 'تقييمات العملاء',
    shoppingBenefits: 'مزايا التسوق في SHOPNEXA MERIDIAN STORE',
    newsletterTitle: 'انضم إلى قائمة SHOPNEXA MERIDIAN STORE',
    newsletterSubtitle: 'احصل على أحدث الإصدارات والعروض الحصرية.',
    subscribe: 'اشتراك',
    telegramSupport: 'دعم تيليجرام',
  },
  es: {
    tagline: 'EL FUTURO DE LAS COMPRAS',
    globalMessage: 'Un Destino Global de Compras — Ediciones Directas y Aliados Verificados',
    menuHome: 'INICIO',
    menuShop: 'TIENDA',
    menuCategories: 'CATEGORÍAS',
    searchPlaceholder: 'Buscar productos, marcas, SKUs...',
    account: 'Cuenta',
    wishlist: 'Favoritos',
    cart: 'Carrito',
    trackOrder: 'Rastrear',
    admin: 'Admin',
    viewDetails: 'Ver Detalles',
    addToCart: 'Añadir al Carrito',
    buyNowDirect: 'Comprar Ahora — Pago Directo',
    buyOnAliExpress: 'COMPRAR AHORA',
    ownProductLabel: 'SHOPNEXA MERIDIAN STORE Directo',
    affiliateProductLabel: 'Socio de Confianza',
    featuredProducts: 'Productos Destacados',
    newArrivals: 'Novedades',
    trendingProducts: 'Tendencias',
    bestSellers: 'Más Vendidos',
    specialOffers: 'Ofertas Especiales',
    allProducts: 'Todos los Productos',
    latestUploads: 'Últimos Productos',
    ownProducts: 'Productos Propios',
    affiliateProducts: 'Productos de Confianza',
    discountProducts: 'Productos con Descuento',
    newCollections: 'Nuevas Colecciones',
    featuredCollections: 'Colecciones Destacadas',
    recommendedProducts: 'Recomendado para Ti',
    customerReviews: 'Reseñas de Clientes',
    shoppingBenefits: 'Por Qué Comprar en SHOPNEXA MERIDIAN STORE',
    newsletterTitle: 'Únete a SHOPNEXA MERIDIAN STORE',
    newsletterSubtitle: 'Recibe lanzamientos exclusivos y ofertas de temporada.',
    subscribe: 'Suscribirse',
    telegramSupport: 'Soporte Telegram',
  },
};

export function t(lang: LanguageCode, key: string): string {
  return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key;
}
