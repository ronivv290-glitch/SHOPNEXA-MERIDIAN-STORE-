import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: "AIzaSyAxUQDv9r2aEo3dZ1T5DYZN5yUMPzZR94Q",
  authDomain: "ronju-b33f3.firebaseapp.com",
  projectId: "ronju-b33f3",
  storageBucket: "ronju-b33f3.firebasestorage.app",
  messagingSenderId: "705815246873",
  appId: "1:705815246873:web:edfbb9f4171fe07760d288",
  measurementId: "G-TW09WV3E5E",
};

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
