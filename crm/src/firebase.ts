import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, type Firestore } from 'firebase/firestore';

/**
 * Configuração do Firebase, lida das variáveis VITE_FIREBASE_* (arquivo .env).
 * Sem configuração, o CRM roda no modo local (dados no navegador).
 * Estes valores identificam o projeto e não são senhas: a proteção dos dados
 * vem das regras em firestore.rules.
 */
const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const cloudEnabled = Boolean(config.apiKey && config.projectId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let fs: Firestore | null = null;

if (cloudEnabled) {
  app = initializeApp(config);
  auth = getAuth(app);
  fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
  // para testes locais com o emulador: VITE_FIREBASE_EMULATOR=1
  if (env.VITE_FIREBASE_EMULATOR === '1') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(fs, '127.0.0.1', 8080);
  }
}

export function fbAuth(): Auth {
  if (!auth) throw new Error('Firebase não configurado');
  return auth;
}

export function fbDb(): Firestore {
  if (!fs) throw new Error('Firebase não configurado');
  return fs;
}
