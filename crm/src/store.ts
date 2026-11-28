import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Contact, Conversation, DB, Deal, Message, Note, Pipeline, Stage, StageKind, Task, User, WaNumber } from './types';
import { demoDb, emptyDb } from './seed';
import { nowIso, phoneKey, uid } from './utils';
import { applyInbound, previewText, type Inbound } from './whatsapp';
import { cloudEnabled } from './firebase';
import * as cloud from './cloud';

/**
 * Camada de dados. Todas as telas usam só as funções deste arquivo.
 *
 * Dois modos:
 * - local: grava no navegador (localStorage), sem login de verdade;
 * - nuvem: Firebase (Auth + Firestore), ativado pelas variáveis VITE_FIREBASE_*.
 *   O estado em memória é alimentado em tempo real pelo Firestore e cada
 *   alteração é gravada lá (ver cloud.ts).
 */

export const MODE: 'local' | 'nuvem' = cloudEnabled ? 'nuvem' : 'local';

const KEY = 'zardo-crm:db:v1';
const SESSION_KEY = 'zardo-crm:session';

function load(): DB {
  if (MODE === 'nuvem') return emptyDb();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      // bancos salvos antes do WhatsApp não têm estas listas
      if (parsed && parsed.version === 1) return { ...parsed, waNumbers: parsed.waNumbers ?? [], conversations: parsed.conversations ?? [], messages: parsed.messages ?? [] };
    }
  } catch {
    /* sem storage disponível: segue com dados de demonstração em memória */
  }
  return demoDb();
}

let db: DB = load();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function persist() {
  if (MODE !== 'local') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* ignora: storage cheio ou bloqueado */
  }
}

function commit(next: DB) {
  const prev = db;
  db = next;
  persist();
  notify();
  if (MODE === 'nuvem') {
    cloud.writeDiff(prev, next).catch((e: unknown) => {
      console.error(e);
      setSession({ error: 'Não foi possível salvar na nuvem. Verifique a conexão e tente de novo.' });
    });
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDb(): DB {
  return useSyncExternalStore(subscribe, () => db);
}

export function getDb(): DB {
  return db;
}

// ---------- sessão ----------
/**
 * status:
 * - carregando: aguardando o Firebase responder
 * - fora: ninguém logado
 * - pendente: conta criada, aguardando o gestor liberar
 * - pronto: pode usar
 */
export interface Session {
  status: 'carregando' | 'fora' | 'pendente' | 'pronto';
  userId: string | null;
  email: string | null;
  error: string | null;
}

let session: Session = (() => {
  if (MODE === 'nuvem') return { status: 'carregando', userId: null, email: null, error: null } as Session;
  let userId: string | null = null;
  try {
    userId = localStorage.getItem(SESSION_KEY);
  } catch {
    /* ok */
  }
  return { status: userId ? 'pronto' : 'fora', userId, email: null, error: null } as Session;
})();

function setSession(patch: Partial<Session>) {
  session = { ...session, ...patch };
  notify();
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, () => session);
}

export function clearError() {
  setSession({ error: null });
}

/** modo local: entra escolhendo a pessoa */
export function login(userId: string) {
  setSession({ status: 'pronto', userId });
  try {
    localStorage.setItem(SESSION_KEY, userId);
  } catch {
    /* ok */
  }
}

export function logout() {
  if (MODE === 'nuvem') {
    void cloud.signOutUser();
    return;
  }
  setSession({ status: 'fora', userId: null });
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ok */
  }
}

export function currentUser(d: DB = db): User | null {
  if (session.status !== 'pronto') return null;
  return d.users.find((u) => u.id === session.userId && u.active) ?? null;
}

if (MODE === 'nuvem') {
  cloud.start({
    onSignedOut: () => {
      db = emptyDb();
      setSession({ status: 'fora', userId: null, email: null });
    },
    onPending: (userId, email) => setSession({ status: 'pendente', userId, email }),
    onReady: (userId, email) => setSession({ status: 'pronto', userId, email, error: null }),
    onCollection: (name, docs) => {
      db = { ...db, [name]: docs } as DB;
      notify();
    },
    onSettings: (settings) => {
      db = { ...db, settings };
      notify();
    },
    onError: (msg) => setSession({ error: msg }),
    getDb: () => db,
  });
}

// ---------- permissões ----------
export function canSeeDeal(user: User, deal: Deal): boolean {
  return user.role === 'gestor' || deal.ownerId === user.id || deal.ownerId === null;
}

export function visibleDeals(d: DB, user: User): Deal[] {
  return d.deals.filter((x) => canSeeDeal(user, x));
}

// ---------- helpers de leitura ----------
export function stagesOf(d: DB, pipelineId: string): Stage[] {
  return d.stages.filter((s) => s.pipelineId === pipelineId).sort((a, b) => a.order - b.order);
}

export function stageById(d: DB, id: string): Stage | undefined {
  return d.stages.find((s) => s.id === id);
}

function statusForKind(kind: StageKind): Deal['status'] {
  return kind === 'ganho' ? 'ganho' : kind === 'perdido' ? 'perdido' : 'aberto';
}

// ---------- negócios ----------
export function createDeal(input: Partial<Deal> & { pipelineId: string; title: string }, byUserId: string): Deal {
  const stages = stagesOf(db, input.pipelineId);
  const stage = stages.find((s) => s.id === input.stageId) ?? stages.find((s) => s.kind === 'aberta') ?? stages[0]!;
  const t = nowIso();
  const deal: Deal = {
    id: uid(),
    title: input.title,
    contactId: input.contactId ?? null,
    pipelineId: input.pipelineId,
    stageId: stage.id,
    value: input.value ?? 0,
    ownerId: input.ownerId === undefined ? byUserId : input.ownerId,
    status: statusForKind(stage.kind),
    tags: input.tags ?? [],
    origin: input.origin ?? '',
    channel: input.channel ?? 'organico',
    utm: input.utm ?? { source: '', medium: '', campaign: '', content: '', term: '' },
    lossReason: '',
    createdAt: t,
    updatedAt: t,
    stageChangedAt: t,
    closedAt: stage.kind === 'aberta' ? null : t,
  };
  commit({
    ...db,
    deals: [deal, ...db.deals],
    events: [...db.events, { id: uid(), dealId: deal.id, fromStageId: null, toStageId: stage.id, byUserId, at: t }],
  });
  return deal;
}

export function updateDeal(id: string, patch: Partial<Omit<Deal, 'id' | 'stageId' | 'status'>>) {
  commit({
    ...db,
    deals: db.deals.map((d) => (d.id === id ? { ...d, ...patch, updatedAt: nowIso() } : d)),
  });
}

/** Move o negócio de etapa (ou de funil) e registra na jornada. */
export function moveDeal(id: string, toStageId: string, byUserId: string, lossReason = '') {
  const deal = db.deals.find((d) => d.id === id);
  const stage = stageById(db, toStageId);
  if (!deal || !stage || deal.stageId === toStageId) return;
  const t = nowIso();
  const status = statusForKind(stage.kind);
  commit({
    ...db,
    deals: db.deals.map((d) =>
      d.id === id
        ? {
            ...d,
            pipelineId: stage.pipelineId,
            stageId: stage.id,
            status,
            lossReason: status === 'perdido' ? lossReason || d.lossReason : '',
            closedAt: status === 'aberto' ? null : t,
            stageChangedAt: t,
            updatedAt: t,
          }
        : d,
    ),
    events: [...db.events, { id: uid(), dealId: id, fromStageId: deal.stageId, toStageId: stage.id, byUserId, at: t }],
  });
}

export function deleteDeal(id: string) {
  for (const c of db.conversations) if (c.dealId === id) patchConversation(c.id, { dealId: null });
  commit({
    ...db,
    deals: db.deals.filter((d) => d.id !== id),
    notes: db.notes.filter((n) => n.dealId !== id),
    tasks: db.tasks.filter((t) => t.dealId !== id),
    events: db.events.filter((e) => e.dealId !== id),
  });
}

// ---------- notas ----------
export function addNote(dealId: string, authorId: string, text: string) {
  const note: Note = { id: uid(), dealId, authorId, text, createdAt: nowIso() };
  commit({
    ...db,
    notes: [...db.notes, note],
    deals: db.deals.map((d) => (d.id === dealId ? { ...d, updatedAt: note.createdAt } : d)),
  });
}

export function deleteNote(id: string) {
  commit({ ...db, notes: db.notes.filter((n) => n.id !== id) });
}

// ---------- tarefas ----------
export function addTask(input: Omit<Task, 'id' | 'createdAt' | 'doneAt'>) {
  commit({ ...db, tasks: [...db.tasks, { ...input, id: uid(), createdAt: nowIso(), doneAt: null }] });
}

export function toggleTask(id: string) {
  commit({
    ...db,
    tasks: db.tasks.map((t) => (t.id === id ? { ...t, doneAt: t.doneAt ? null : nowIso() } : t)),
  });
}

export function updateTask(id: string, patch: Partial<Task>) {
  commit({ ...db, tasks: db.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
}

export function deleteTask(id: string) {
  commit({ ...db, tasks: db.tasks.filter((t) => t.id !== id) });
}

// ---------- contatos ----------
export function saveContact(c: Partial<Contact> & { name: string }): Contact {
  if (c.id) {
    const existing = db.contacts.find((x) => x.id === c.id);
    if (existing) {
      const next = { ...existing, ...c } as Contact;
      next.phoneKey = phoneKey(next.phone);
      commit({ ...db, contacts: db.contacts.map((x) => (x.id === c.id ? next : x)) });
      return next;
    }
  }
  const contact: Contact = {
    id: uid(),
    name: c.name,
    phone: c.phone ?? '',
    phoneKey: phoneKey(c.phone ?? ''),
    email: c.email ?? '',
    company: c.company ?? '',
    city: c.city ?? '',
    notes: c.notes ?? '',
    createdAt: nowIso(),
  };
  commit({ ...db, contacts: [contact, ...db.contacts] });
  return contact;
}

export function deleteContact(id: string) {
  for (const c of db.conversations) if (c.contactId === id) patchConversation(c.id, { contactId: null });
  commit({
    ...db,
    contacts: db.contacts.filter((c) => c.id !== id),
    deals: db.deals.map((d) => (d.contactId === id ? { ...d, contactId: null } : d)),
  });
}

// ---------- configurações: funis e etapas ----------
export function addPipeline(name: string) {
  const p: Pipeline = { id: uid(), name, order: db.pipelines.length };
  const base: [string, StageKind][] = [
    ['Novo', 'aberta'],
    ['Em andamento', 'aberta'],
    ['Ganho', 'ganho'],
    ['Perdido', 'perdido'],
  ];
  commit({
    ...db,
    pipelines: [...db.pipelines, p],
    stages: [...db.stages, ...base.map(([n, kind], i) => ({ id: uid(), pipelineId: p.id, name: n, order: i, kind }))],
  });
  return p;
}

export function renamePipeline(id: string, name: string) {
  commit({ ...db, pipelines: db.pipelines.map((p) => (p.id === id ? { ...p, name } : p)) });
}

export function deletePipeline(id: string): string | null {
  if (db.deals.some((d) => d.pipelineId === id)) return 'Este funil tem negócios. Mova ou exclua os negócios antes.';
  if (db.pipelines.length <= 1) return 'É preciso ter pelo menos um funil.';
  commit({
    ...db,
    pipelines: db.pipelines.filter((p) => p.id !== id),
    stages: db.stages.filter((s) => s.pipelineId !== id),
  });
  return null;
}

export function addStage(pipelineId: string, name: string, kind: StageKind) {
  const list = stagesOf(db, pipelineId);
  // nova etapa aberta entra antes das etapas de fechamento
  const firstClosing = list.findIndex((s) => s.kind !== 'aberta');
  const pos = kind === 'aberta' && firstClosing >= 0 ? firstClosing : list.length;
  const stage: Stage = { id: uid(), pipelineId, name, order: pos, kind };
  const reordered = [...list.slice(0, pos), stage, ...list.slice(pos)].map((s, i) => ({ ...s, order: i }));
  commit({ ...db, stages: [...db.stages.filter((s) => s.pipelineId !== pipelineId), ...reordered] });
}

export function updateStage(id: string, patch: Partial<Pick<Stage, 'name' | 'kind'>>) {
  const stage = stageById(db, id);
  if (!stage) return;
  const next = { ...stage, ...patch };
  commit({
    ...db,
    stages: db.stages.map((s) => (s.id === id ? next : s)),
    deals: patch.kind
      ? db.deals.map((d) => (d.stageId === id ? { ...d, status: statusForKind(next.kind), closedAt: next.kind === 'aberta' ? null : d.closedAt ?? nowIso() } : d))
      : db.deals,
  });
}

export function moveStage(id: string, dir: -1 | 1) {
  const stage = stageById(db, id);
  if (!stage) return;
  const list = stagesOf(db, stage.pipelineId);
  const i = list.findIndex((s) => s.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  const reordered = list.map((s, k) => ({ ...s, order: k }));
  commit({ ...db, stages: [...db.stages.filter((s) => s.pipelineId !== stage.pipelineId), ...reordered] });
}

export function deleteStage(id: string): string | null {
  const stage = stageById(db, id);
  if (!stage) return null;
  if (db.deals.some((d) => d.stageId === id)) return 'Esta etapa tem negócios. Mova-os para outra etapa antes.';
  if (stagesOf(db, stage.pipelineId).length <= 1) return 'O funil precisa de pelo menos uma etapa.';
  commit({ ...db, stages: db.stages.filter((s) => s.id !== id) });
  return null;
}

// ---------- configurações: equipe e listas ----------
export function saveUser(u: Partial<User> & { name: string; email: string; role: User['role'] }) {
  if (u.id) {
    commit({ ...db, users: db.users.map((x) => (x.id === u.id ? ({ ...x, ...u } as User) : x)) });
  } else {
    commit({ ...db, users: [...db.users, { id: uid(), active: true, ...u } as User] });
  }
}

export function setSettings(patch: Partial<DB['settings']>) {
  commit({ ...db, settings: { ...db.settings, ...patch } });
}

// ---------- backup ----------
export function exportJson(): string {
  return JSON.stringify(db, null, 2);
}

export function importJson(text: string): string | null {
  try {
    const parsed = JSON.parse(text) as DB;
    if (parsed.version !== 1 || !Array.isArray(parsed.deals) || !Array.isArray(parsed.users)) return 'Arquivo inválido.';
    if (MODE === 'nuvem') {
      // Na nuvem a equipe é a das contas reais: responsáveis são ligados pelo e-mail.
      const byEmail = new Map(db.users.map((u) => [u.email.toLowerCase(), u.id]));
      const map = new Map(parsed.users.map((u) => [u.id, byEmail.get(u.email.toLowerCase()) ?? null]));
      const me = session.userId!;
      const remap = (id: string | null) => (id ? map.get(id) ?? null : null);
      commit({
        ...parsed,
        users: db.users,
        contacts: parsed.contacts.map((c) => ({ ...c, phoneKey: phoneKey(c.phone) })),
        // números e conversas do WhatsApp não vêm do modo local
        waNumbers: db.waNumbers,
        conversations: db.conversations,
        messages: [],
        deals: parsed.deals.map((d) => ({ ...d, ownerId: remap(d.ownerId) })),
        tasks: parsed.tasks.map((t) => ({ ...t, ownerId: remap(t.ownerId) ?? me })),
        notes: parsed.notes.map((n) => ({ ...n, authorId: remap(n.authorId) ?? me })),
        events: parsed.events.map((e) => ({ ...e, byUserId: remap(e.byUserId) ?? me })),
      });
      return null;
    }
    commit(parsed);
    return null;
  } catch {
    return 'Não foi possível ler o arquivo.';
  }
}

export function resetDemo() {
  commit(demoDb());
  logout();
}

// ---------- WhatsApp ----------
export function canSeeConversation(user: User, c: Conversation): boolean {
  return user.role === 'gestor' || c.ownerId === user.id || c.ownerId === null;
}

/** Mensagens de uma conversa (na nuvem, lidas sob demanda e em tempo real). */
export function useMessages(conversationId: string | null): Message[] {
  const d = useDb();
  const [cloudMsgs, setCloudMsgs] = useState<Message[]>([]);
  useEffect(() => {
    if (MODE !== 'nuvem' || !conversationId) return;
    setCloudMsgs([]);
    return cloud.listenMessages(conversationId, setCloudMsgs, (msg) => setSession({ error: msg }));
  }, [conversationId]);
  if (!conversationId) return [];
  if (MODE === 'nuvem') return cloudMsgs;
  return d.messages.filter((m) => m.conversationId === conversationId).sort((a, b) => a.at.localeCompare(b.at));
}

function patchConversation(id: string, patch: Partial<Conversation>) {
  commit({ ...db, conversations: db.conversations.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  if (MODE === 'nuvem') cloud.patchDoc('conversations', id, patch).catch(cloudError);
}

function cloudError(e: unknown) {
  console.error(e);
  setSession({ error: 'Não foi possível salvar na nuvem. Verifique a conexão e tente de novo.' });
}

export function sendMessage(conversationId: string, text: string, userId: string) {
  const conv = db.conversations.find((c) => c.id === conversationId);
  if (!conv || !text.trim()) return;
  const at = nowIso();
  const msg: Message = {
    id: uid(),
    conversationId,
    direction: 'out',
    type: 'texto',
    text: text.trim(),
    at,
    // modo local: simula o envio na hora
    status: MODE === 'nuvem' ? 'pendente' : 'enviada',
    authorId: userId,
  };
  const patch: Partial<Conversation> = { lastMessageAt: at, lastMessageText: msg.text, lastFrom: 'empresa', unread: 0 };
  if (MODE === 'nuvem') {
    const meta = db.waNumbers.find((n) => n.id === conv.numberId)?.provider === 'meta';
    cloud
      .createMessage(msg, !meta)
      .then(() => (meta ? cloud.callFunction('whatsapp-send', { conversationId, messageId: msg.id }) : null))
      .catch((e: unknown) => setSession({ error: e instanceof Error ? e.message : 'Não foi possível enviar.' }));
    patchConversation(conversationId, patch);
  } else {
    commit({ ...db, messages: [...db.messages, msg], conversations: db.conversations.map((c) => (c.id === conversationId ? { ...c, ...patch } : c)) });
  }
}

export function markConversationRead(id: string) {
  const conv = db.conversations.find((c) => c.id === id);
  if (conv && conv.unread > 0) patchConversation(id, { unread: 0 });
}

/** Define o atendente; se o negócio ligado estiver sem dono, ele também passa a ser dessa pessoa. */
export function assignConversation(id: string, ownerId: string | null) {
  const conv = db.conversations.find((c) => c.id === id);
  if (!conv) return;
  patchConversation(id, { ownerId });
  const deal = conv.dealId ? db.deals.find((d) => d.id === conv.dealId) : undefined;
  if (deal && deal.ownerId === null && ownerId) updateDeal(deal.id, { ownerId });
}

export function linkConversationDeal(id: string, dealId: string | null) {
  const deal = dealId ? db.deals.find((d) => d.id === dealId) : undefined;
  patchConversation(id, { dealId, ...(deal?.contactId ? { contactId: deal.contactId } : {}) });
}

/** Cria contato (se faltar) e negócio a partir da conversa. */
export function createDealFromConversation(id: string, byUserId: string): string | null {
  const conv = db.conversations.find((c) => c.id === id);
  const num = conv && db.waNumbers.find((n) => n.id === conv.numberId);
  if (!conv || !num) return null;
  let contactId = conv.contactId;
  if (!contactId) contactId = saveContact({ name: conv.name, phone: conv.phone }).id;
  const deal = createDeal(
    { title: conv.name, pipelineId: num.pipelineId, stageId: num.stageId, contactId, ownerId: conv.ownerId ?? byUserId, origin: 'WhatsApp', channel: 'organico' },
    byUserId,
  );
  patchConversation(id, { dealId: deal.id, contactId, ownerId: conv.ownerId ?? byUserId });
  return deal.id;
}

// números de WhatsApp (configuração do gestor)
function patchWaNumber(id: string, patch: Partial<WaNumber>) {
  const full = { ...patch, updatedAt: nowIso() };
  commit({ ...db, waNumbers: db.waNumbers.map((n) => (n.id === id ? { ...n, ...full } : n)) });
  if (MODE === 'nuvem') cloud.patchDoc('waNumbers', id, full).catch(cloudError);
}

export function addWaNumber(label: string, pipelineId: string, stageId: string, defaultOwnerId: string | null, provider: 'meta' | 'evolution' = 'meta'): WaNumber {
  const slug = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'numero';
  const n: WaNumber = {
    id: uid(),
    label,
    provider,
    phoneNumberId: '',
    instance: `zardo-${slug}-${uid().slice(0, 4)}`,
    phone: '',
    status: 'desconectado',
    qr: null,
    pipelineId,
    stageId,
    defaultOwnerId,
    command: null,
    updatedAt: nowIso(),
  };
  commit({ ...db, waNumbers: [...db.waNumbers, n] });
  if (MODE === 'nuvem') cloud.setDocument('waNumbers', n.id, n).catch(cloudError);
  return n;
}

export function updateWaNumber(id: string, patch: Partial<Pick<WaNumber, 'label' | 'pipelineId' | 'stageId' | 'defaultOwnerId' | 'phoneNumberId'>>) {
  patchWaNumber(id, patch);
}

export function connectWaNumber(id: string) {
  if (MODE === 'nuvem') return patchWaNumber(id, { command: 'conectar' });
  // modo local: simula a leitura do QR Code
  patchWaNumber(id, { status: 'aguardando_qr', qr: DEMO_QR });
  setTimeout(() => {
    const n = db.waNumbers.find((x) => x.id === id);
    if (n?.status === 'aguardando_qr') patchWaNumber(id, { status: 'conectado', qr: null, phone: n.phone || '55519' + String(Math.floor(10000000 + Math.random() * 89999999)) });
  }, 6000);
}

/** API oficial: confere o Phone Number ID com a Meta (pela função do Netlify). */
export async function verifyWaNumber(id: string): Promise<string | null> {
  const n = db.waNumbers.find((x) => x.id === id);
  if (!n?.phoneNumberId) return 'Informe o Phone Number ID.';
  if (MODE === 'local') {
    patchWaNumber(id, { status: 'conectado', phone: n.phone || '5551999990009' });
    return null;
  }
  try {
    const r = await cloud.callFunction<{ ok: boolean; error?: string }>('whatsapp-verify', { numberId: id });
    return r.ok ? null : r.error ?? 'Não foi possível conectar.';
  } catch (e) {
    return e instanceof Error ? e.message : 'Não foi possível conectar.';
  }
}

export function disconnectWaNumber(id: string) {
  const n = db.waNumbers.find((x) => x.id === id);
  if (MODE === 'nuvem' && n?.provider === 'meta') {
    cloud.callFunction('whatsapp-verify', { numberId: id, action: 'desligar' }).catch(cloudError);
    return;
  }
  if (MODE === 'nuvem') return patchWaNumber(id, { command: 'desconectar' });
  patchWaNumber(id, { status: 'desconectado', qr: null });
}

export function deleteWaNumber(id: string): string | null {
  const n = db.waNumbers.find((x) => x.id === id);
  if (!n) return null;
  if (n.status !== 'desconectado') return 'Desconecte o número antes de excluir.';
  commit({ ...db, waNumbers: db.waNumbers.filter((x) => x.id !== id) });
  if (MODE === 'nuvem') cloud.removeDoc('waNumbers', id).catch(cloudError);
  return null;
}

/** Modo local: simula um cliente mandando mensagem (para demonstração). */
export function simulateInbound(m: Omit<Inbound, 'at'>) {
  if (MODE !== 'local') return;
  const systemUser = db.users.find((u) => u.role === 'gestor')?.id ?? '';
  commit(applyInbound(db, { ...m, at: nowIso() }, systemUser));
}

export { previewText };

/** QR Code ilustrativo do modo demonstração (não conecta nada). */
const DEMO_QR = (() => {
  let r = 7;
  const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  const finder = (x: number, y: number) => (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16);
  let cells = '';
  for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) if (!finder(x, y) && rnd() > 0.5) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  const eye = (x: number, y: number) =>
    `<rect x="${x}" y="${y}" width="7" height="7"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 29 29" shape-rendering="crispEdges"><rect x="-2" y="-2" width="29" height="29" fill="#fff"/><g fill="#0f172a">${cells}${eye(0, 0)}${eye(18, 0)}${eye(0, 18)}</g></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
})();
