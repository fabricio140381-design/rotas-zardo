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
import { FieldValue } from 'firebase-admin/firestore';
import { jidToPhone, mapAck, parseContent, phoneKey, previewText, toIso } from './parse.mjs';

/** id de usuário gravado na jornada quando o negócio é criado pelo WhatsApp */
export const SYSTEM_USER = 'whatsapp';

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
    const waId = key.id ?? randomUUID();

    // já registrada? (envio pelo CRM ecoa como fromMe; webhooks podem repetir)
    const idx = await db.collection('waIndex').doc(waId).get();
    if (idx.exists) return;

    const phone = phoneKey(rawPhone);
    const at = toIso(m.messageTimestamp);
    const name = (!fromMe && m.pushName) || phone;
    const convId = `${num.id}_${phone}`;
    const convRef = db.collection('conversations').doc(convId);
    const convSnap = await convRef.get();
    let conv = convSnap.exists ? convSnap.data() : null;

    // contato
    let contactId = conv?.contactId ?? null;
    if (!contactId) {
      const found = await db.collection('contacts').where('phoneKey', '==', phone).limit(1).get();
      if (!found.empty) contactId = found.docs[0].id;
      else if (!fromMe) {
        contactId = randomUUID();
        await db.collection('contacts').doc(contactId).set({ id: contactId, name, phone, phoneKey: phone, email: '', company: '', city: '', notes: '', createdAt: at });
      }
    }

    // negócio: o ligado à conversa (se aberto), senão um aberto do contato no funil do número, senão um novo
    let dealId = null;
    let dealOwner;
    if (conv?.dealId) {
      const d = await db.collection('deals').doc(conv.dealId).get();
      if (d.exists && d.data().status === 'aberto') {
        dealId = d.id;
        dealOwner = d.data().ownerId;
      }
    }
    if (!dealId && contactId) {
      const open = await db.collection('deals').where('contactId', '==', contactId).get();
      const d = open.docs.map((x) => x.data()).find((x) => x.pipelineId === num.pipelineId && x.status === 'aberto');
      if (d) {
        dealId = d.id;
        dealOwner = d.ownerId;
      }
    }
    if (!dealId && contactId && !fromMe) {
      const stageSnap = await db.collection('stages').doc(num.stageId).get();
      if (stageSnap.exists) {
        dealId = randomUUID();
        dealOwner = num.defaultOwnerId ?? null;
        const batch = db.batch();
        batch.set(db.collection('deals').doc(dealId), {
          id: dealId,
          title: name,
          contactId,
          pipelineId: num.pipelineId,
          stageId: num.stageId,
          value: 0,
          ownerId: dealOwner,
          status: 'aberto',
          tags: [],
          origin: 'WhatsApp',
          channel: 'organico',
          utm: { source: 'whatsapp', medium: num.label, campaign: '', content: '', term: '' },
          lossReason: '',
          createdAt: at,
          updatedAt: at,
          stageChangedAt: at,
          closedAt: null,
        });
        const evId = randomUUID();
        batch.set(db.collection('events').doc(evId), { id: evId, dealId, fromStageId: null, toStageId: num.stageId, byUserId: SYSTEM_USER, at });
        await batch.commit();
      }
    }

    const preview = previewText(content.type, content.text, content.fileName);
    const msgId = `wa_${waId}`;
    const msgRef = convRef.collection('messages').doc(msgId);
    const batch = db.batch();
    if (!conv) {
      conv = {
        id: convId,
        numberId: num.id,
        phone,
        name,
        contactId,
        dealId,
        ownerId: dealOwner !== undefined ? dealOwner : num.defaultOwnerId ?? null,
        lastMessageAt: at,
        lastMessageText: preview,
        lastFrom: fromMe ? 'empresa' : 'cliente',
        unread: fromMe ? 0 : 1,
      };
      batch.set(convRef, conv);
    } else {
      const patch = {
        lastMessageAt: at,
        lastMessageText: preview,
        lastFrom: fromMe ? 'empresa' : 'cliente',
        unread: fromMe ? 0 : FieldValue.increment(1),
      };
      if (!conv.contactId && contactId) patch.contactId = contactId;
      if (dealId && dealId !== conv.dealId) patch.dealId = dealId;
      // só atualiza se a mensagem for mais nova que a última registrada
      if (at >= (conv.lastMessageAt ?? '')) batch.update(convRef, patch);
      else if (patch.contactId || patch.dealId) batch.update(convRef, { ...(patch.contactId ? { contactId } : {}), ...(patch.dealId ? { dealId } : {}) });
    }
    batch.set(msgRef, {
      id: msgId,
      conversationId: convId,
      direction: fromMe ? 'out' : 'in',
      type: content.type,
      text: content.text,
      ...(content.fileName ? { fileName: content.fileName } : {}),
      at,
      status: fromMe ? 'enviada' : 'recebida',
      authorId: null,
      waId,
    });
    batch.set(db.collection('waIndex').doc(waId), { path: msgRef.path });
    await batch.commit();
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
