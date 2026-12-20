# SHOPNEXA MERIDIAN STORE — Web Update Package (Gemini + Firebase)

এই ফোল্ডারে থাকা ফাইলগুলো আপনার **আগের React + Express ওয়েবসাইটে (`ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-`)** নিরাপদে আপলোড করার জন্য তৈরি করা হয়েছে। এতে আপনার **আগের কোনো ফাইল মুছবে না বা নষ্ট হবে না**।

## ১) কোন ফাইল কোথায় আপলোড করবেন
আপনার GitHub রিপোজিটরিতে শুধু এই ৩টি নতুন ফাইল যোগ/আপডেট করুন:
1. `web-update-package/src/firebase.ts` → রিপোজিটরিতে: `src/firebase.ts`
2. `web-update-package/src/components/AdminAiEditorPanel.tsx` → রিপোজিটরিতে: `src/components/AdminAiEditorPanel.tsx`
3. `web-update-package/server/aiEditorRoute.ts` → রিপোজিটরিতে: `server/aiEditorRoute.ts`

## ২) প্যাকেজ ইনস্টল (শুধু ১টি)
আপনার ওয়েবসাইটে `@google/genai`, `express`, `lucide-react` আগে থেকেই আছে। শুধু `firebase` ইনস্টল করুন:
```bash
npm install firebase
```

## ৩) `server.ts`-এ ২ লাইন যোগ করুন
যেখানে আপনার অন্যান্য Express রাউটগুলো মাউন্ট করা আছে, সেখানে যোগ করুন:
```ts
import { mountAiEditorRoute } from './server/aiEditorRoute';
// ...
mountAiEditorRoute(app /*, { requireAdmin: আপনার_admin_middleware } */);
```

## ৪) `AdminDashboard.tsx`-এর **ভিতরে** Gemini AI ট্যাব হিসেবে বসান
`AdminDashboard`-এর ট্যাব লিস্টে `'gemini'` (Google Gemini AI) ট্যাব যোগ করুন এবং ওই ট্যাবে ক্লিক করলেই চ্যাট ওপেন হবে:
```tsx
import { AdminAiEditorPanel } from './AdminAiEditorPanel';
// ট্যাবের ভেতর:
{activeTab === 'gemini' && (
  <AdminAiEditorPanel
    storeSnapshot={{ settings, products, orders, paymentSettings }}
    onApplyPatch={async (patch) => {
      // এখানে settingsPatchJson / productPatchJson / entityPatchJson অনুযায়ী
      // আপনার বিদ্যমান StoreContext বা API কল করে আপডেট সেভ করুন
    }}
  />
)}
```

## ৫) Environment Variables (Render / `.env`)
`web-update-package/env.example.txt` দেখে **Render Dashboard → Environment**-এ বসান:
- `GEMINI_API_KEY` (Google AI Studio থেকে)
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, ইত্যাদি (Firebase Console → Project `gen-lang-client-0041539163` → Web App থেকে)

> ⚠️ **নিরাপত্তা:** কখনো কোনো আসল API key সরাসরি কোডে বা GitHub-এ কমিট করবেন না। সব সময় Render/Environment Variables ব্যবহার করুন।
