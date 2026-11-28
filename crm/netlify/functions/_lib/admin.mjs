// Firebase Admin nas funções do Netlify.
// A chave da conta de serviço fica na variável FIREBASE_SERVICE_ACCOUNT
// (o conteúdo do arquivo JSON, colado nas variáveis de ambiente do Netlify).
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
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('Falta a variável FIREBASE_SERVICE_ACCOUNT no Netlify.');
  const json = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  const sa = JSON.parse(json);
  initializeApp({ credential: cert(sa), projectId: sa.project_id || projectId });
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
