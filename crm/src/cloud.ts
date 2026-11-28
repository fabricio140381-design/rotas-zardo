import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { fbAuth, fbDb } from './firebase';
import { defaultPipelines, emptyDb } from './seed';
import type { DB, Message, Settings, User } from './types';

/** Coleções do Firestore, com o mesmo nome dos campos de DB. */
const COLLECTIONS = ['users', 'pipelines', 'stages', 'contacts', 'deals', 'notes', 'tasks', 'events'] as const;
/**
 * Coleções que a ponte do WhatsApp também altera: são lidas em tempo real,
 * mas gravadas campo a campo (patchDoc), nunca pelo writeDiff, para não
 * sobrescrever o que a ponte acabou de gravar.
 */
const LIVE_ONLY = ['conversations', 'waNumbers'] as const;
type CollName = (typeof COLLECTIONS)[number] | (typeof LIVE_ONLY)[number];

interface Handlers {
  onSignedOut: () => void;
  onPending: (userId: string, email: string | null) => void;
  onReady: (userId: string, email: string | null) => void;
  onCollection: (name: CollName, docs: unknown[]) => void;
  onSettings: (s: Settings) => void;
  onError: (msg: string) => void;
  getDb: () => DB;
}

let h: Handlers;
let profileUnsub: Unsubscribe | null = null;
let dataUnsubs: Unsubscribe[] = [];
let subscribedAs: string | null = null; // "uid:papel" da assinatura atual
let creatingProfile = false;
let pendingName = '';

function stopData() {
  dataUnsubs.forEach((u) => u());
  dataUnsubs = [];
  subscribedAs = null;
}

function stopAll() {
  stopData();
  profileUnsub?.();
  profileUnsub = null;
}

export function start(handlers: Handlers) {
  h = handlers;
  onAuthStateChanged(fbAuth(), (fbUser) => {
    stopAll();
    if (!fbUser) {
      h.onSignedOut();
      return;
    }
    const uid = fbUser.uid;
    retries = 0;
    profileUnsub = onSnapshot(
      doc(fbDb(), 'users', uid),
      { includeMetadataChanges: true },
      (snap) => {
        // espera o servidor confirmar o perfil antes de abrir as outras leituras
        if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
        if (!snap.exists()) {
          void ensureProfile(uid, fbUser.email ?? '', pendingName || fbUser.displayName || fbUser.email || 'Usuário');
          return;
        }
        const me = snap.data() as User;
        if (!me.active) {
          stopData();
          h.onPending(uid, fbUser.email);
          return;
        }
        subscribeData(me);
        h.onReady(uid, fbUser.email);
      },
      (err) => h.onError(friendly(err)),
    );
  });
}

function subscribeData(me: User) {
  const key = `${me.id}:${me.role}`;
  if (subscribedAs === key) return;
  stopData();
  subscribedAs = key;
  const fs = fbDb();
  const gestor = me.role === 'gestor';
  const listen = (name: CollName, q = collection(fs, name) as ReturnType<typeof collection> | ReturnType<typeof query>) => {
    dataUnsubs.push(
      onSnapshot(
        q,
        (snap) => h.onCollection(name, snap.docs.map((d) => d.data())),
        (err) => retry(me, err),
      ),
    );
  };
  for (const name of [...COLLECTIONS, ...LIVE_ONLY]) {
    if (!gestor && (name === 'deals' || name === 'conversations')) {
      // vendedor: os próprios + os sem responsável (duas consultas, juntadas aqui)
      const parts: Record<'meus' | 'semDono', unknown[]> = { meus: [], semDono: [] };
      const emit = () => h.onCollection(name, [...parts.meus, ...parts.semDono]);
      const sub = (key: keyof typeof parts, q: ReturnType<typeof query>) =>
        dataUnsubs.push(
          onSnapshot(
            q,
            (snap) => {
              parts[key] = snap.docs.map((d) => d.data());
              emit();
            },
            (err) => retry(me, err),
          ),
        );
      sub('meus', query(collection(fs, name), where('ownerId', '==', me.id)));
      sub('semDono', query(collection(fs, name), where('ownerId', '==', null)));
    } else if (!gestor && name === 'tasks') listen(name, query(collection(fs, 'tasks'), where('ownerId', '==', me.id)));
    else listen(name);
  }
  dataUnsubs.push(
    onSnapshot(
      doc(fs, 'config', 'settings'),
      (snap) => h.onSettings(snap.exists() ? (snap.data() as Settings) : emptyDb().settings),
      (err) => retry(me, err),
    ),
  );
}

/** Uma leitura caiu (ex.: permissão ainda propagando): reabre todas em alguns segundos. */
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retries = 0;
function retry(me: User, err: unknown) {
  if (retryTimer) return;
  if (retries >= 5) {
    h.onError(friendly(err));
    return;
  }
  retries++;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (subscribedAs !== `${me.id}:${me.role}`) return;
    subscribedAs = null;
    subscribeData(me);
  }, 1500 * retries);
}

/**
 * Cria o perfil de quem acabou de criar a conta.
 * A primeira pessoa do sistema vira gestor (e cria os funis padrão);
 * as demais ficam aguardando o gestor liberar.
 */
async function ensureProfile(uid: string, email: string, name: string) {
  if (creatingProfile) return;
  creatingProfile = true;
  try {
    const fs = fbDb();
    const boot = await getDoc(doc(fs, 'meta', 'bootstrap'));
    if (!boot.exists()) {
      const b = writeBatch(fs);
      b.set(doc(fs, 'meta', 'bootstrap'), { uid, at: new Date().toISOString() });
      b.set(doc(fs, 'users', uid), { id: uid, name, email, role: 'gestor', active: true } satisfies User);
      await b.commit();
      const base = defaultPipelines();
      const b2 = writeBatch(fs);
      base.pipelines.forEach((p) => b2.set(doc(fs, 'pipelines', p.id), p));
      base.stages.forEach((s) => b2.set(doc(fs, 'stages', s.id), s));
      b2.set(doc(fs, 'config', 'settings'), emptyDb().settings);
      await b2.commit();
    } else {
      const b = writeBatch(fs);
      b.set(doc(fs, 'users', uid), { id: uid, name, email, role: 'vendedor', active: false } satisfies User);
      await b.commit();
    }
  } catch (e) {
    h.onError(friendly(e));
  } finally {
    creatingProfile = false;
  }
}

// ---------- autenticação ----------
export async function signUp(name: string, email: string, password: string): Promise<string | null> {
  try {
    pendingName = name.trim();
    const cred = await createUserWithEmailAndPassword(fbAuth(), email.trim(), password);
    await updateProfile(cred.user, { displayName: pendingName });
    return null;
  } catch (e) {
    return friendly(e);
  }
}

export async function signIn(email: string, password: string): Promise<string | null> {
  try {
    await signInWithEmailAndPassword(fbAuth(), email.trim(), password);
    return null;
  } catch (e) {
    return friendly(e);
  }
}

export async function resetPassword(email: string): Promise<string | null> {
  try {
    await sendPasswordResetEmail(fbAuth(), email.trim());
    return null;
  } catch (e) {
    return friendly(e);
  }
}

export async function signOutUser() {
  await signOut(fbAuth());
}

// ---------- gravação ----------
/**
 * Grava no Firestore só o que mudou entre dois estados.
 * As funções do store trocam objetos alterados por cópias novas, então
 * comparar a referência basta para saber o que mudou.
 */
export async function writeDiff(prev: DB, next: DB) {
  const fs = fbDb();
  const ops: ((b: WriteBatch) => void)[] = [];
  for (const name of COLLECTIONS) {
    const before = new Map((prev[name] as { id: string }[]).map((x) => [x.id, x]));
    const after = next[name] as { id: string }[];
    const seen = new Set<string>();
    for (const item of after) {
      seen.add(item.id);
      if (before.get(item.id) !== item) ops.push((b) => b.set(doc(fs, name, item.id), item));
    }
    for (const id of before.keys()) if (!seen.has(id)) ops.push((b) => b.delete(doc(fs, name, id)));
  }
  if (prev.settings !== next.settings) ops.push((b) => b.set(doc(fs, 'config', 'settings'), next.settings));
  // o Firestore aceita até 500 operações por lote
  for (let i = 0; i < ops.length; i += 450) {
    const b = writeBatch(fs);
    ops.slice(i, i + 450).forEach((op) => op(b));
    await b.commit();
  }
}

// ---------- WhatsApp ----------
export function listenMessages(conversationId: string, cb: (m: Message[]) => void, onErr: (msg: string) => void): () => void {
  const q = query(collection(fbDb(), 'conversations', conversationId, 'messages'), orderBy('at'), limitToLast(300));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => d.data() as Message)),
    (err) => onErr(friendly(err)),
  );
}

/** Mensagem de saída: a ponte vê o status "pendente" e entrega pelo WhatsApp. */
export async function createMessage(m: Message, viaOutbox: boolean) {
  const fs = fbDb();
  const b = writeBatch(fs);
  b.set(doc(fs, 'conversations', m.conversationId, 'messages', m.id), m);
  // QR Code: fila que a ponte observa. API oficial: o CRM chama a função de envio.
  if (viaOutbox) b.set(doc(fs, 'outbox', m.id), { conversationId: m.conversationId, messageId: m.id, at: m.at });
  await b.commit();
}

/** Chama uma função do Netlify com o login do usuário. */
export async function callFunction<T>(name: string, body: object): Promise<T> {
  const user = fbAuth().currentUser;
  if (!user) throw new Error('Faça login novamente.');
  const token = await user.getIdToken();
  const res = await fetch(`/.netlify/functions/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Erro ${res.status} no servidor do CRM.`);
  return data;
}

export async function patchDoc(coll: 'conversations' | 'waNumbers', id: string, patch: Record<string, unknown>) {
  await updateDoc(doc(fbDb(), coll, id), patch);
}

export async function setDocument(coll: 'waNumbers', id: string, data: object) {
  await setDoc(doc(fbDb(), coll, id), data);
}

export async function removeDoc(coll: 'waNumbers', id: string) {
  await deleteDoc(doc(fbDb(), coll, id));
}

function friendly(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email': 'E-mail inválido.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/email-already-in-use': 'Já existe uma conta com este e-mail. Use "Entrar".',
    'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
    'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
    'auth/network-request-failed': 'Sem conexão com a internet.',
    'permission-denied': 'Sem permissão para esta ação.',
    unavailable: 'Sem conexão com o servidor. As alterações serão enviadas quando a conexão voltar.',
  };
  return map[code] ?? (e instanceof Error ? e.message : 'Erro inesperado.');
}
