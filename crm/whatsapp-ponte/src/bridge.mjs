// Ponte WhatsApp (Evolution API) ↔ Zardo CRM (Firestore).
//
// - Recebe os webhooks da Evolution API: QR Code, conexão, mensagens e
//   confirmações de entrega/leitura, e grava no Firestore.
// - Observa no Firestore:
//     waNumbers.command  → conectar (gera QR Code) / desconectar
//     outbox             → mensagens escritas no CRM para enviar
//
// Usa o Admin SDK do Firebase (ignora as regras de segurança), por isso roda
// só no servidor, com a chave de conta de serviço.

import { randomUUID } from 'node:crypto';
import { jidToPhone, mapAck, parseContent, phoneKey, toIso } from './parse.mjs';
import { recordMessage, SYSTEM_USER } from './record.mjs';

export { SYSTEM_USER };

export function createBridge({ db, evolution, log = console }) {
  /** instância → número (cache do snapshot de waNumbers) */
  const numbers = new Map();
  const busy = new Set();
  let queue = Promise.resolve();
  /** processa um item por vez, na ordem de chegada (evita duplicar contato/negócio) */
  const serial = (fn) => {
    const p = queue.then(fn, fn);
    queue = p.catch((e) => log.error('[ponte]', e));
    return p;
  };

  // ---------- comandos do CRM ----------
  async function handleCommand(n) {
    if (!n.command || busy.has(n.id)) return;
    busy.add(n.id);
    const ref = db.collection('waNumbers').doc(n.id);
    try {
      if (n.command === 'conectar') {
        const { qr, state } = await evolution.connect(n.instance);
        if (state === 'open') await ref.update({ status: 'conectado', qr: null, command: null, updatedAt: new Date().toISOString() });
        else await ref.update({ status: 'aguardando_qr', qr: qr ?? null, command: null, updatedAt: new Date().toISOString() });
      } else if (n.command === 'desconectar') {
        await evolution.logout(n.instance);
        await ref.update({ status: 'desconectado', qr: null, command: null, updatedAt: new Date().toISOString() });
      }
    } catch (e) {
      log.error(`[ponte] comando ${n.command} em ${n.instance} falhou:`, e.message);
      await ref.update({ command: null, updatedAt: new Date().toISOString() }).catch(() => {});
    } finally {
      busy.delete(n.id);
    }
  }

  // ---------- envio ----------
  async function sendOutbox(doc) {
    const { conversationId, messageId } = doc.data();
    if (busy.has(doc.id)) return;
    busy.add(doc.id);
    try {
      const convSnap = await db.collection('conversations').doc(conversationId).get();
      const msgRef = db.collection('conversations').doc(conversationId).collection('messages').doc(messageId);
      const msgSnap = await msgRef.get();
      if (!convSnap.exists || !msgSnap.exists) {
        await doc.ref.delete();
        return;
      }
      const conv = convSnap.data();
      const msg = msgSnap.data();
      const num = [...numbers.values()].find((x) => x.id === conv.numberId);
      if (!num || num.status !== 'conectado') return; // fica na fila até o número conectar
      try {
        const waId = await evolution.sendText(num.instance, conv.phone, msg.text);
        const batch = db.batch();
        batch.update(msgRef, { status: 'enviada', ...(waId ? { waId } : {}) });
        if (waId) batch.set(db.collection('waIndex').doc(waId), { path: msgRef.path });
        batch.delete(doc.ref);
        await batch.commit();
      } catch (e) {
        log.error('[ponte] envio falhou:', e.message);
        const batch = db.batch();
        batch.update(msgRef, { status: 'erro', error: 'O WhatsApp recusou o envio. Confira se o número do cliente está correto.' });
        batch.delete(doc.ref);
        await batch.commit();
      }
    } finally {
      busy.delete(doc.id);
    }
  }

  async function flushOutbox() {
    const snap = await db.collection('outbox').get();
    for (const d of snap.docs) await serial(() => sendOutbox(d));
  }

  // ---------- webhooks ----------
  async function onWebhook(body) {
    const event = String(body?.event ?? '').toLowerCase().replace(/_/g, '.');
    const instance = body?.instance ?? body?.instanceName ?? body?.data?.instance;
    const num = numbers.get(instance);
    if (!num) {
      log.warn(`[ponte] webhook de instância desconhecida: ${instance} (${event})`);
      return;
    }
    const ref = db.collection('waNumbers').doc(num.id);
    const now = new Date().toISOString();

    if (event === 'qrcode.updated') {
      const qr = body.data?.qrcode?.base64 ?? body.data?.base64 ?? null;
      if (qr) await ref.update({ status: 'aguardando_qr', qr, updatedAt: now });
      return;
    }

    if (event === 'connection.update') {
      const state = body.data?.state;
      if (state === 'open') {
        const phone = phoneKey(jidToPhone(body.data?.wuid ?? body.sender ?? '') ?? '');
        await ref.update({ status: 'conectado', qr: null, ...(phone ? { phone } : {}), updatedAt: now });
        await flushOutbox();
      } else if (state === 'close') {
        await ref.update({ status: 'desconectado', qr: null, updatedAt: now });
      }
      return;
    }

    if (event === 'messages.upsert') {
      const items = Array.isArray(body.data) ? body.data : body.data?.messages ?? [body.data];
      for (const m of items) await serial(() => onMessage(num, m));
      return;
    }

    if (event === 'messages.update') {
      const items = Array.isArray(body.data) ? body.data : [body.data];
      for (const u of items) {
        const waId = u?.keyId ?? u?.key?.id ?? u?.messageId;
        const status = mapAck(u?.status ?? u?.update?.status);
        if (!waId || !status) continue;
        const idx = await db.collection('waIndex').doc(waId).get();
        if (!idx.exists) continue;
        const msgRef = db.doc(idx.data().path);
        const cur = (await msgRef.get()).data();
        const order = ['pendente', 'enviada', 'entregue', 'lida'];
        // nunca volta o status (ex.: "entregue" chegando depois de "lida")
        if (cur && cur.direction === 'out' && order.indexOf(status) > order.indexOf(cur.status)) await msgRef.update({ status });
      }
    }
  }

  async function onMessage(num, m) {
    const key = m?.key ?? {};
    const rawPhone = jidToPhone(key.remoteJid) ?? jidToPhone(key.remoteJidAlt) ?? jidToPhone(key.senderPn ?? '');
    if (!rawPhone) return; // grupo, status, canal
    const content = parseContent(m.message);
    if (!content) return;
    const fromMe = Boolean(key.fromMe);
    await recordMessage(db, num, {
      phone: rawPhone,
      name: !fromMe ? m.pushName : '',
      content,
      fromMe,
      waId: key.id ?? randomUUID(),
      at: toIso(m.messageTimestamp),
    });
  }

  // ---------- início ----------
  function start() {
    const unsubs = [];
    unsubs.push(
      db.collection('waNumbers').onSnapshot(
        (snap) => {
          numbers.clear();
          for (const d of snap.docs) {
            const n = d.data();
            numbers.set(n.instance, n);
            if (n.command) void handleCommand(n);
          }
        },
        (e) => log.error('[ponte] leitura de waNumbers falhou:', e.message),
      ),
    );
    unsubs.push(
      db.collection('outbox').onSnapshot(
        (snap) => {
          for (const ch of snap.docChanges()) if (ch.type === 'added') void serial(() => sendOutbox(ch.doc));
        },
        (e) => log.error('[ponte] leitura da fila de envio falhou:', e.message),
      ),
    );
    return () => unsubs.forEach((u) => u());
  }

  /** confere o estado real de cada número (ex.: depois de reiniciar o servidor) */
  async function syncStates() {
    for (const n of numbers.values()) {
      try {
        const state = await evolution.state(n.instance);
        const status = state === 'open' ? 'conectado' : n.status === 'aguardando_qr' && state === 'connecting' ? 'aguardando_qr' : 'desconectado';
        if (status !== n.status) await db.collection('waNumbers').doc(n.id).update({ status, ...(status !== 'aguardando_qr' ? { qr: null } : {}), updatedAt: new Date().toISOString() });
      } catch {
        // instância ainda não existe na Evolution: segue desconectado
      }
    }
    await flushOutbox();
  }

  return { start, onWebhook, syncStates, flushOutbox, idle: () => queue };
}
