// Firebase Admin nas funções do Netlify.
// Credenciais da conta de serviço do Firebase, nas variáveis de ambiente do Netlify:
//   FIREBASE_CLIENT_EMAIL  campo "client_email" do arquivo JSON da chave
//   FIREBASE_PRIVATE_KEY   campo "private_key" do arquivo JSON da chave
// (o Netlify limita as variáveis a ~4 KB no total, por isso não usamos o JSON inteiro)
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function init() {
  if (getApps().length) return;
  const projectId = process.env.FIREBASE_PROJECT_ID || 'crm-zardo';
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    initializeApp({ projectId });
    return;
  }
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // aceita a chave colada com quebras de linha reais ou com "\n"
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').replace(/^"|"$/g, '');
  if (!clientEmail || !privateKey) throw new Error('Faltam FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY nas variáveis do Netlify.');
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
}

export function db() {
  init();
  return getFirestore();
}

export function auth() {
  init();
  return getAuth();
}

export function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Confere o login do CRM (token do Firebase) e devolve o usuário ativo. */
export async function requireUser(req) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) throw Object.assign(new Error('Faça login novamente.'), { status: 401 });
  let decoded;
  try {
    decoded = await auth().verifyIdToken(token);
  } catch {
    throw Object.assign(new Error('Sessão expirada. Faça login novamente.'), { status: 401 });
  }
  const snap = await db().collection('users').doc(decoded.uid).get();
  const user = snap.data();
  if (!user || !user.active) throw Object.assign(new Error('Usuário sem acesso liberado.'), { status: 403 });
  return user;
}
