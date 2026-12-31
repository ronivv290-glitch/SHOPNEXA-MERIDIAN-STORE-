import type { PaymentMethod } from '../src/types.ts';
import { extractJsonObject, generateWithFreeBackupProviders, getFreeAiProviderStatus } from './freeAiFallback.ts';

export function isGatewayEnvConfigured(gateway: PaymentMethod): boolean {
  if (gateway === 'bkash') {
    return Boolean(
      process.env.BKASH_APP_KEY?.trim() &&
        process.env.BKASH_APP_SECRET?.trim() &&
        process.env.BKASH_USERNAME?.trim() &&
        process.env.BKASH_PASSWORD?.trim()
    );
  }
  if (gateway === 'nagad') {
    return Boolean(
      process.env.NAGAD_MERCHANT_ID?.trim() &&
        process.env.NAGAD_PUBLIC_KEY?.trim() &&
        process.env.NAGAD_PRIVATE_KEY?.trim()
    );
  }
  if (gateway === 'cod') {
    return true;
  }
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export interface GatewayVerificationResult {
  verified: boolean;
  gatewayReference: string;
  mode: 'live_api' | 'merchant_verification_pending';
  message: string;
}

export async function verifyGatewayTransaction(
  gateway: PaymentMethod,
  transactionId: string,
  amount: number,
  sandboxMode: boolean
): Promise<GatewayVerificationResult> {
  if (gateway === 'cod') {
    return {
      verified: false,
      gatewayReference: 'COD_ON_DELIVERY',
      mode: 'merchant_verification_pending',
      message: 'Cash on Delivery selected. Payment will be collected upon delivery.',
    };
  }

  if (gateway === 'bkash' && isGatewayEnvConfigured('bkash')) {
    const baseUrl = sandboxMode
      ? 'https://tokenized.sandbox.bka.sh/v1.2.0-beta'
      : 'https://tokenized.pay.bka.sh/v1.2.0-beta';
    try {
      const tokenRes = await fetch(`${baseUrl}/tokenized/checkout/token/grant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          username: process.env.BKASH_USERNAME!,
          password: process.env.BKASH_PASSWORD!,
        },
        body: JSON.stringify({
          app_key: process.env.BKASH_APP_KEY,
          app_secret: process.env.BKASH_APP_SECRET,
        }),
      });
      if (tokenRes.ok) {
        const tokenData = (await tokenRes.json()) as { id_token?: string };
        if (tokenData.id_token && transactionId) {
          const searchRes = await fetch(`${baseUrl}/tokenized/checkout/general/searchTransaction`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: tokenData.id_token,
              'X-APP-Key': process.env.BKASH_APP_KEY!,
            },
            body: JSON.stringify({ trxID: transactionId }),
          });
          if (searchRes.ok) {
            const trxData = (await searchRes.json()) as {
              transactionStatus?: string;
              amount?: string;
              trxID?: string;
            };
            const paidAmount = Number(trxData.amount || 0);
            if (trxData.transactionStatus === 'Completed' && paidAmount >= amount) {
              return {
                verified: true,
                gatewayReference: trxData.trxID || transactionId,
                mode: 'live_api',
                message: 'bKash transaction verified via official API.',
              };
            }
          }
        }
      }
    } catch {
      // Fall through to merchant verification queue if gateway network call fails
    }
  }

  if (gateway === 'nagad' && isGatewayEnvConfigured('nagad')) {
    const baseUrl = sandboxMode
      ? 'https://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs'
      : 'https://api.mynagad.com/api/dfs';
    try {
      const checkRes = await fetch(`${baseUrl}/verify/payment/${encodeURIComponent(transactionId)}`);
      if (checkRes.ok) {
        const data = (await checkRes.json()) as { status?: string; amount?: string; issuerPaymentRefNo?: string };
        if (data.status === 'Success' && Number(data.amount || 0) >= amount) {
          return {
            verified: true,
            gatewayReference: data.issuerPaymentRefNo || transactionId,
            mode: 'live_api',
            message: 'Nagad transaction verified via official API.',
          };
        }
      }
    } catch {
      // Fall through to merchant verification queue
    }
  }

  return {
    verified: false,
    gatewayReference: transactionId || '',
    mode: 'merchant_verification_pending',
    message: 'Transaction ID recorded and queued for merchant payment verification.',
  };
}

export interface TrxAiAnalysisResult {
  transactionId: string;
  gateway: 'bkash' | 'nagad';
  verdict: 'likely_valid' | 'suspicious' | 'invalid';
  riskLevel: 'low' | 'medium' | 'high';
  formatValid: boolean;
  isDuplicate: boolean;
  looksLikePinOrOtp: boolean;
  aiUsed: boolean;
  aiError?: string;
  reasonBn: string;
  reasonEn: string;
  manualNoteBn: string;
  manualNoteEn: string;
  checkedAt: string;
}

const OBVIOUS_FAKE_TRX_PATTERN = /(TEST|FAKE|DEMO|ABCD|XXXX|NONE|NULL|TRXID|SAMPLE|123456|000000|111111|999999)/i;

export async function analyzeTrxIdWithAi(params: {
  gateway: 'bkash' | 'nagad';
  transactionId: string;
  amount?: number;
  isDuplicate?: boolean;
}): Promise<TrxAiAnalysisResult> {
  const gateway = params.gateway === 'nagad' ? 'nagad' : 'bkash';
  const gwLabelBn = gateway === 'bkash' ? 'বিকাশ সেন্ড মানি' : 'নগদ সেন্ড মানি';
  const gwLabelEn = gateway === 'bkash' ? 'bKash Send Money' : 'Nagad Send Money';
  const cleanTrx = String(params.transactionId || '').trim().toUpperCase();
  const isDuplicate = Boolean(params.isDuplicate);
  const manualNoteBn = `চূড়ান্ত নিশ্চিতকরণের জন্য অনুগ্রহ করে আপনার ${gwLabelBn} SMS বা অ্যাপে টাকা জমা হয়েছে কিনা মিলিয়ে নিন।`;
  const manualNoteEn = `For final confirmation, always verify actual receipt in your ${gwLabelEn} SMS or app before shipping.`;
  const checkedAt = new Date().toISOString();

  if (!cleanTrx) {
    return {
      transactionId: '',
      gateway,
      verdict: 'invalid',
      riskLevel: 'high',
      formatValid: false,
      isDuplicate: false,
      looksLikePinOrOtp: false,
      aiUsed: false,
      reasonBn: 'কোনো ট্রানজেকশন আইডি (TrxID) দেওয়া হয়নি।',
      reasonEn: 'No Transaction ID (TrxID) was provided.',
      manualNoteBn,
      manualNoteEn,
      checkedAt,
    };
  }

  // Never accept 4-6 digit PIN/OTP values
  const looksLikePinOrOtp = /^\d{4,6}$/.test(cleanTrx);
  if (looksLikePinOrOtp) {
    return {
      transactionId: cleanTrx,
      gateway,
      verdict: 'invalid',
      riskLevel: 'high',
      formatValid: false,
      isDuplicate,
      looksLikePinOrOtp: true,
      aiUsed: false,
      reasonBn: 'এটি PIN বা OTP কোড মনে হচ্ছে! নিরাপত্তার জন্য কখনোই পিন/ওটিপি দেবেন না—আসল ট্রানজেকশন আইডি (TrxID) লিখুন।',
      reasonEn: 'This looks like a PIN or OTP! Never enter your PIN/OTP—please enter the actual Transaction ID (TrxID).',
      manualNoteBn,
      manualNoteEn,
      checkedAt,
    };
  }

  if (isDuplicate) {
    return {
      transactionId: cleanTrx,
      gateway,
      verdict: 'invalid',
      riskLevel: 'high',
      formatValid: true,
      isDuplicate: true,
      looksLikePinOrOtp: false,
      aiUsed: false,
      reasonBn: 'এই TrxID আগে আরেকটি অর্ডারে ব্যবহৃত হয়েছে। একই ট্রানজেকশন আইডি দুবার ব্যবহার করা যাবে না।',
      reasonEn: 'This TrxID has already been used in another order and cannot be reused.',
      manualNoteBn,
      manualNoteEn,
      checkedAt,
    };
  }

  const formatValid = /^[A-Z0-9]{8,12}$/.test(cleanTrx);
  const repeatedChars = /(.)\1{4,}/.test(cleanTrx);
  const obviousFake = OBVIOUS_FAKE_TRX_PATTERN.test(cleanTrx);
  const onlyDigits = /^\d+$/.test(cleanTrx);
  const onlyLetters = /^[A-Z]+$/.test(cleanTrx);

  const deterministicSuspicious = repeatedChars || obviousFake || (onlyDigits && cleanTrx.length < 9) || onlyLetters;
  let verdict: TrxAiAnalysisResult['verdict'] = !formatValid
    ? 'invalid'
    : deterministicSuspicious
    ? 'suspicious'
    : 'likely_valid';
  let riskLevel: TrxAiAnalysisResult['riskLevel'] = !formatValid
    ? 'high'
    : deterministicSuspicious
    ? 'high'
    : 'low';
  let reasonBn = !formatValid
    ? `${gwLabelBn}-এর TrxID সাধারণত ৮-১২ অক্ষরের ইংরেজি বড় হাতের অক্ষর ও সংখ্যা হয়। সঠিক TrxID দিন।`
    : deterministicSuspicious
    ? 'এই TrxID-তে সন্দেহজনক প্যাটার্ন পাওয়া গেছে (যেমন বারবার একই অক্ষর বা সাধারণ শব্দ)। SMS থেকে হুবহু TrxID দিন।'
    : `${gwLabelBn} TrxID-এর ফরম্যাট সঠিক আছে এবং আগে ব্যবহৃত হয়নি।`;
  let reasonEn = !formatValid
    ? `${gwLabelEn} TrxID is normally 8–12 uppercase letters and digits. Please double-check your SMS.`
    : deterministicSuspicious
    ? 'Suspicious pattern detected in this TrxID. Please copy the exact ID from your SMS.'
    : `${gwLabelEn} TrxID format looks valid and is not a duplicate.`;

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const backupStatus = getFreeAiProviderStatus();
  if (!apiKey && !backupStatus.groqConfigured && !backupStatus.openRouterConfigured) {
    return {
      transactionId: cleanTrx,
      gateway,
      verdict,
      riskLevel,
      formatValid,
      isDuplicate: false,
      looksLikePinOrOtp: false,
      aiUsed: false,
      aiError: 'GEMINI_API_KEY (or free backup GROQ_API_KEY / OPENROUTER_API_KEY) is missing in environment variables.',
      reasonBn,
      reasonEn,
      manualNoteBn,
      manualNoteEn,
      checkedAt,
    };
  }

  try {
    const trxSystemInstruction =
      'You are a careful Bangladesh mobile-money (bKash Send Money / Nagad Send Money) TrxID format and fraud-pattern checker. ' +
      'You CANNOT confirm whether actual money was received in the wallet—never claim money arrived or payment is settled. ' +
      'Only assess whether the TrxID format looks realistic (bKash is usually 10 uppercase alphanumeric chars mixing letters & digits; Nagad is usually 8 uppercase alphanumeric chars) or suspicious/invalid. ' +
      'Keep reasonBn (short natural Bengali) and reasonEn (short English) to 1 clear sentence each.';
    const trxInputJson = JSON.stringify({
      gateway: gwLabelEn,
      trxId: cleanTrx,
      amountUsd: typeof params.amount === 'number' && Number.isFinite(params.amount) ? Number(params.amount.toFixed(2)) : null,
      length: cleanTrx.length,
      formatValid,
      hasLettersAndDigits: /[A-Z]/.test(cleanTrx) && /\d/.test(cleanTrx),
      repeatedChars,
      obviousFake,
      isDuplicate: false,
    });

    let rawJson = '';
    let lastAiErr: unknown = null;

    if (apiKey) {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      for (const model of ['gemini-helium', 'gemini-3.5-flash-lite'] as const) {
        try {
          const interaction = await ai.interactions.create({
            model,
            store: false,
            system_instruction: trxSystemInstruction,
            input: trxInputJson,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  verdict: { type: 'string', enum: ['likely_valid', 'suspicious', 'invalid'] },
                  riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
                  reasonBn: { type: 'string' },
                  reasonEn: { type: 'string' },
                },
                required: ['verdict', 'riskLevel', 'reasonBn', 'reasonEn'],
              },
            },
            generation_config: {
              thinking_level: 'low',
            },
          });
          rawJson = interaction?.output_text?.trim() || '';
          if (rawJson) break;
        } catch (e) {
          lastAiErr = e;
        }
      }
    }

    if (!rawJson && (backupStatus.groqConfigured || backupStatus.openRouterConfigured)) {
      const backup = await generateWithFreeBackupProviders({
        systemInstruction: `${trxSystemInstruction}\nReturn strictly valid JSON: {"verdict":"likely_valid"|"suspicious"|"invalid","riskLevel":"low"|"medium"|"high","reasonBn":string,"reasonEn":string}.`,
        userPrompt: trxInputJson,
        jsonMode: true,
        maxTokens: 300,
      });
      if (backup?.text) rawJson = backup.text;
    }

    if (!rawJson) {
      throw lastAiErr || new Error('Empty AI verification response');
    }
    const parsed = extractJsonObject<{
      verdict?: string;
      riskLevel?: string;
      reasonBn?: string;
      reasonEn?: string;
    }>(rawJson);
    if (!parsed) {
      throw new Error('Invalid JSON from AI verification');
    }

    // Keep strict deterministic floor (AI cannot downgrade invalid/suspicious patterns to safe)
    const aiVerdict: TrxAiAnalysisResult['verdict'] =
      parsed.verdict === 'invalid' || parsed.verdict === 'suspicious' || parsed.verdict === 'likely_valid'
        ? parsed.verdict
        : verdict;
    const rank = { likely_valid: 0, suspicious: 1, invalid: 2 } as const;
    if (rank[aiVerdict] > rank[verdict]) {
      verdict = aiVerdict;
    }

    const aiRisk: TrxAiAnalysisResult['riskLevel'] =
      parsed.riskLevel === 'low' || parsed.riskLevel === 'medium' || parsed.riskLevel === 'high'
        ? parsed.riskLevel
        : riskLevel;
    const riskRank = { low: 0, medium: 1, high: 2 } as const;
    if (riskRank[aiRisk] > riskRank[riskLevel]) {
      riskLevel = aiRisk;
    }

    if (parsed.reasonBn && typeof parsed.reasonBn === 'string') {
      reasonBn = parsed.reasonBn.trim().slice(0, 260);
    }
    if (parsed.reasonEn && typeof parsed.reasonEn === 'string') {
      reasonEn = parsed.reasonEn.trim().slice(0, 260);
    }

    return {
      transactionId: cleanTrx,
      gateway,
      verdict,
      riskLevel,
      formatValid,
      isDuplicate: false,
      looksLikePinOrOtp: false,
      aiUsed: true,
      reasonBn,
      reasonEn,
      manualNoteBn,
      manualNoteEn,
      checkedAt,
    };
  } catch (err) {
    return {
      transactionId: cleanTrx,
      gateway,
      verdict,
      riskLevel,
      formatValid,
      isDuplicate: false,
      looksLikePinOrOtp: false,
      aiUsed: false,
      aiError: err instanceof Error ? err.message : 'AI verification unavailable',
      reasonBn,
      reasonEn,
      manualNoteBn,
      manualNoteEn,
      checkedAt,
    };
  }
}
