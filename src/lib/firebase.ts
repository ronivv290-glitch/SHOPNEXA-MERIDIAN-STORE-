import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  "projectId": "gen-lang-client-0093622760",
  "appId": "1:545653016397:web:d2cd3fe8f9c1a39c161904",
  "apiKey": "AIzaSyCD2oL07xFfgi25k3jVk225OD31CQs0muc",
  "authDomain": "gen-lang-client-0093622760.firebaseapp.com",
  "firestoreDatabaseId": "ai-studio-81faf151-3e40-434b-a2bf-3313f38bcd35",
  "storageBucket": "gen-lang-client-0093622760.firebasestorage.app",
  "messagingSenderId": "545653016397",
  "measurementId": "",
  "oAuthClientId": "545653016397-3787pjuvqcivt9r6d7nhhgdn90cmpfp5.apps.googleusercontent.com",
  "recaptchaSiteKey": ""
};

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
