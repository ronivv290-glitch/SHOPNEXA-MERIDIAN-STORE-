export type SupportedLanguage = 'en' | 'bn' | 'ar' | 'es';

export interface VisitorLocaleProfile {
  countryCode: string;
  countryName: string;
  currency: string;
  language: SupportedLanguage;
}

export const SUPPORTED_CURRENCY_CODES = new Set([
  'USD',
  'BDT',
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'MYR',
  'SGD',
  'CAD',
  'AUD',
  'INR',
]);

const EUROZONE_COUNTRY_NAMES: Record<string, string> = {
  DE: 'Germany',
  FR: 'France',
  IT: 'Italy',
  NL: 'Netherlands',
  BE: 'Belgium',
  AT: 'Austria',
  IE: 'Ireland',
  PT: 'Portugal',
  FI: 'Finland',
  GR: 'Greece',
  LU: 'Luxembourg',
  SK: 'Slovakia',
  SI: 'Slovenia',
  EE: 'Estonia',
  LV: 'Latvia',
  LT: 'Lithuania',
  MT: 'Malta',
  CY: 'Cyprus',
  HR: 'Croatia',
};

const ARABIC_USD_COUNTRIES: Record<string, string> = {
  QA: 'Qatar',
  KW: 'Kuwait',
  OM: 'Oman',
  BH: 'Bahrain',
  EG: 'Egypt',
  JO: 'Jordan',
  LB: 'Lebanon',
  IQ: 'Iraq',
  MA: 'Morocco',
  TN: 'Tunisia',
  DZ: 'Algeria',
  LY: 'Libya',
  YE: 'Yemen',
  SD: 'Sudan',
  PS: 'Palestine',
};

const SPANISH_USD_COUNTRIES: Record<string, string> = {
  MX: 'Mexico',
  AR: 'Argentina',
  CO: 'Colombia',
  CL: 'Chile',
  PE: 'Peru',
  VE: 'Venezuela',
  EC: 'Ecuador',
  GT: 'Guatemala',
  CU: 'Cuba',
  DO: 'Dominican Republic',
  HN: 'Honduras',
  PY: 'Paraguay',
  SV: 'El Salvador',
  NI: 'Nicaragua',
  CR: 'Costa Rica',
  PA: 'Panama',
  UY: 'Uruguay',
  BO: 'Bolivia',
};

const OTHER_COUNTRY_NAMES: Record<string, string> = {
  JP: 'Japan',
  KR: 'South Korea',
  CN: 'China',
  TW: 'Taiwan',
  HK: 'Hong Kong',
  TH: 'Thailand',
  VN: 'Vietnam',
  ID: 'Indonesia',
  PH: 'Philippines',
  PK: 'Pakistan',
  NP: 'Nepal',
  LK: 'Sri Lanka',
  TR: 'Turkey',
  BR: 'Brazil',
  NZ: 'New Zealand',
  CH: 'Switzerland',
  SE: 'Sweden',
  NO: 'Norway',
  DK: 'Denmark',
  PL: 'Poland',
  ZA: 'South Africa',
  NG: 'Nigeria',
  KE: 'Kenya',
};

export function resolveLocaleFromCountryCode(rawCode: string | null | undefined): VisitorLocaleProfile {
  const code = (rawCode || '').trim().toUpperCase();

  if (code === 'BD') {
    return {
      countryCode: 'BD',
      countryName: 'Bangladesh',
      currency: 'BDT',
      language: 'bn',
    };
  }

  if (code === 'US' || code === 'PR' || code === 'GU' || code === 'VI' || code === 'AS' || code === 'MP') {
    return {
      countryCode: 'US',
      countryName: 'United States',
      currency: 'USD',
      language: 'en',
    };
  }

  if (code === 'GB' || code === 'UK' || code === 'IM' || code === 'JE' || code === 'GG') {
    return {
      countryCode: 'GB',
      countryName: 'United Kingdom',
      currency: 'GBP',
      language: 'en',
    };
  }

  if (code === 'AE') {
    return {
      countryCode: 'AE',
      countryName: 'United Arab Emirates',
      currency: 'AED',
      language: 'ar',
    };
  }

  if (code === 'SA') {
    return {
      countryCode: 'SA',
      countryName: 'Saudi Arabia',
      currency: 'SAR',
      language: 'ar',
    };
  }

  if (code === 'MY') {
    return {
      countryCode: 'MY',
      countryName: 'Malaysia',
      currency: 'MYR',
      language: 'en',
    };
  }

  if (code === 'SG') {
    return {
      countryCode: 'SG',
      countryName: 'Singapore',
      currency: 'SGD',
      language: 'en',
    };
  }

  if (code === 'IN') {
    return {
      countryCode: 'IN',
      countryName: 'India',
      currency: 'INR',
      language: 'en',
    };
  }

  if (code === 'CA') {
    return {
      countryCode: 'CA',
      countryName: 'Canada',
      currency: 'CAD',
      language: 'en',
    };
  }

  if (code === 'AU') {
    return {
      countryCode: 'AU',
      countryName: 'Australia',
      currency: 'AUD',
      language: 'en',
    };
  }

  if (code === 'ES') {
    return {
      countryCode: 'ES',
      countryName: 'Spain',
      currency: 'EUR',
      language: 'es',
    };
  }

  if (EUROZONE_COUNTRY_NAMES[code]) {
    return {
      countryCode: code,
      countryName: EUROZONE_COUNTRY_NAMES[code],
      currency: 'EUR',
      language: 'en',
    };
  }

  if (ARABIC_USD_COUNTRIES[code]) {
    return {
      countryCode: code,
      countryName: ARABIC_USD_COUNTRIES[code],
      currency: 'USD',
      language: 'ar',
    };
  }

  if (SPANISH_USD_COUNTRIES[code]) {
    return {
      countryCode: code,
      countryName: SPANISH_USD_COUNTRIES[code],
      currency: 'USD',
      language: 'es',
    };
  }

  if (code && /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'ZZ' && code !== 'T1') {
    return {
      countryCode: code,
      countryName: OTHER_COUNTRY_NAMES[code] || 'International',
      currency: 'USD',
      language: 'en',
    };
  }

  return {
    countryCode: 'US',
    countryName: 'United States',
    currency: 'USD',
    language: 'en',
  };
}

const EXACT_TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Asia/Dhaka': 'BD',
  'Asia/Dacca': 'BD',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'America/Anchorage': 'US',
  'America/Detroit': 'US',
  'America/Boise': 'US',
  'America/Juneau': 'US',
  'America/Sitka': 'US',
  'America/Yakutat': 'US',
  'America/Nome': 'US',
  'America/Adak': 'US',
  'America/Menominee': 'US',
  'Pacific/Honolulu': 'US',
  'Europe/London': 'GB',
  'Europe/Belfast': 'GB',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA',
  'Asia/Kuwait': 'KW',
  'Asia/Muscat': 'OM',
  'Asia/Bahrain': 'BH',
  'Africa/Cairo': 'EG',
  'Asia/Amman': 'JO',
  'Asia/Beirut': 'LB',
  'Asia/Baghdad': 'IQ',
  'Africa/Casablanca': 'MA',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Kuching': 'MY',
  'Asia/Singapore': 'SG',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Montreal': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'America/Regina': 'CA',
  'America/St_Johns': 'CA',
  'America/Moncton': 'CA',
  'America/Whitehorse': 'CA',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Australia/Hobart': 'AU',
  'Australia/Darwin': 'AU',
  'Australia/Canberra': 'AU',
  'Europe/Madrid': 'ES',
  'Atlantic/Canary': 'ES',
  'Europe/Berlin': 'DE',
  'Europe/Busingen': 'DE',
  'Europe/Paris': 'FR',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Vienna': 'AT',
  'Europe/Dublin': 'IE',
  'Europe/Lisbon': 'PT',
  'Atlantic/Madeira': 'PT',
  'Atlantic/Azores': 'PT',
  'Europe/Athens': 'GR',
  'Europe/Helsinki': 'FI',
  'Europe/Luxembourg': 'LU',
  'Europe/Bratislava': 'SK',
  'Europe/Ljubljana': 'SI',
  'Europe/Tallinn': 'EE',
  'Europe/Riga': 'LV',
  'Europe/Vilnius': 'LT',
  'Europe/Malta': 'MT',
  'Asia/Nicosia': 'CY',
  'Europe/Zagreb': 'HR',
  'America/Mexico_City': 'MX',
  'America/Cancun': 'MX',
  'America/Monterrey': 'MX',
  'America/Tijuana': 'MX',
  'America/Bogota': 'CO',
  'America/Lima': 'PE',
  'America/Santiago': 'CL',
  'America/Caracas': 'VE',
  'America/Guayaquil': 'EC',
  'America/Guatemala': 'GT',
  'America/Santo_Domingo': 'DO',
  'America/Costa_Rica': 'CR',
  'America/Panama': 'PA',
  'America/Montevideo': 'UY',
  'America/Asuncion': 'PY',
  'America/La_Paz': 'BO',
  'America/Havana': 'CU',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Shanghai': 'CN',
  'Asia/Hong_Kong': 'HK',
  'Asia/Taipei': 'TW',
  'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Jakarta': 'ID',
  'Asia/Manila': 'PH',
  'Asia/Karachi': 'PK',
  'Asia/Kathmandu': 'NP',
  'Asia/Colombo': 'LK',
  'Europe/Istanbul': 'TR',
  'America/Sao_Paulo': 'BR',
  'Pacific/Auckland': 'NZ',
  'Europe/Zurich': 'CH',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Warsaw': 'PL',
};

export function inferCountryCodeFromTimeZone(tz: string | undefined | null): string | null {
  const clean = (tz || '').trim();
  if (!clean || clean === 'UTC' || clean === 'Etc/UTC' || clean === 'GMT') return null;
  if (EXACT_TIMEZONE_TO_COUNTRY[clean]) return EXACT_TIMEZONE_TO_COUNTRY[clean];
  if (clean.startsWith('US/') || clean.startsWith('America/Indiana/') || clean.startsWith('America/Kentucky/') || clean.startsWith('America/North_Dakota/')) {
    return 'US';
  }
  if (clean.startsWith('Canada/')) return 'CA';
  if (clean.startsWith('Australia/')) return 'AU';
  if (clean.startsWith('America/Argentina/')) return 'AR';
  if (clean.startsWith('Brazil/')) return 'BR';
  if (clean.startsWith('Mexico/')) return 'MX';
  return null;
}

export function inferLocaleFromLanguageList(langs: readonly string[]): VisitorLocaleProfile | null {
  for (const raw of langs) {
    const clean = (raw || '').trim();
    if (!clean) continue;
    const parts = clean.replace('_', '-').split('-');
    const primary = (parts[0] || '').toLowerCase();
    const region = parts.slice(1).find((p) => /^[a-zA-Z]{2}$/.test(p))?.toUpperCase();

    if (region) {
      const profile = resolveLocaleFromCountryCode(region);
      // If browser explicitly says e.g. bn-US, stay US/en/USD or if en-BD keep BD? Wait:
      // Someone in the US with en-US gets US/en/USD. Someone in BD with bn-BD gets BD/bn/BDT.
      return profile;
    }

    if (primary === 'bn') return resolveLocaleFromCountryCode('BD');
    if (primary === 'ar') return resolveLocaleFromCountryCode('AE');
    if (primary === 'es') return resolveLocaleFromCountryCode('ES');
    if (primary === 'en') return resolveLocaleFromCountryCode('US');
  }
  return null;
}

export function parseAcceptLanguageHeader(header: string | undefined | null): {
  profile: VisitorLocaleProfile;
  detected: boolean;
} {
  const raw = (header || '').trim();
  if (!raw) {
    return { profile: resolveLocaleFromCountryCode('US'), detected: false };
  }
  const tokens = raw
    .split(',')
    .map((part) => part.split(';')[0]?.trim() || '')
    .filter(Boolean);

  const matched = inferLocaleFromLanguageList(tokens);
  if (matched) {
    return { profile: matched, detected: true };
  }
  return { profile: resolveLocaleFromCountryCode('US'), detected: false };
}

export function detectClientLocale(): VisitorLocaleProfile {
  if (typeof window === 'undefined') {
    return resolveLocaleFromCountryCode('US');
  }

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const tzCountry = inferCountryCodeFromTimeZone(tz);
    if (tzCountry) {
      return resolveLocaleFromCountryCode(tzCountry);
    }
  } catch {
    // ignore Intl error
  }

  try {
    const navLangs = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
      ? [navigator.language]
      : [];
    const byLang = inferLocaleFromLanguageList(navLangs);
    if (byLang) return byLang;
  } catch {
    // ignore navigator error
  }

  return resolveLocaleFromCountryCode('US');
}
