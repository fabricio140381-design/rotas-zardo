// Registro de uma mensagem do WhatsApp no Firestore (usado pela ponte da
// Evolution API e pelas funções da API oficial da Meta no Netlify).
//
// Cliente novo: cria contato e negócio no funil configurado para o número.
// Cliente conhecido: liga ao negócio aberto dele naquele funil, ou abre um novo.
// Idempotente: a mesma mensagem (waId) recebida duas vezes é ignorada.

import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { phoneKey, previewText } from './parse.mjs';

/** id de usuário gravado na jornada quando o negócio é criado pelo WhatsApp */
export const SYSTEM_USER = 'whatsapp';

export async function recordMessage(db, num, { phone: rawPhone, name: rawName, content, fromMe, waId, at, waTo }) {

  // já registrada? (envio pelo CRM ecoa como fromMe; webhooks podem repetir)
  const idx = await db.collection('waIndex').doc(waId).get();
  if (idx.exists) return;

  const phone = phoneKey(rawPhone);
  const name = (!fromMe && rawName) || phone;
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
      ...(waTo ? { waTo } : {}),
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
    if (waTo && waTo !== conv.waTo) patch.waTo = waTo;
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
