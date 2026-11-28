// Envia pelo WhatsApp (API oficial da Meta) uma mensagem escrita no CRM.
// O CRM grava a mensagem como "pendente" e chama esta função com o login do usuário.
import { db, json, requireUser } from './_lib/admin.mjs';
import { friendlyError, sendText } from './_lib/meta.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  let user;
  try {
    user = await requireUser(req);
  } catch (e) {
    return json(e.status ?? 401, { error: e.message });
  }
  const { conversationId, messageId } = await req.json().catch(() => ({}));
  if (!conversationId || !messageId) return json(400, { error: 'Faltam dados da mensagem.' });

  const fs = db();
  const convRef = fs.collection('conversations').doc(String(conversationId));
  const conv = (await convRef.get()).data();
  if (!conv) return json(404, { error: 'Conversa não encontrada.' });
  const mine = conv.ownerId === user.id || conv.ownerId == null;
  if (user.role !== 'gestor' && !mine) return json(403, { error: 'Esta conversa é de outro atendente.' });

  const msgRef = convRef.collection('messages').doc(String(messageId));
  const msg = (await msgRef.get()).data();
  if (!msg || msg.direction !== 'out' || msg.authorId !== user.id) return json(403, { error: 'Mensagem inválida.' });
  if (msg.status !== 'pendente') return json(200, { status: msg.status });

  const num = (await fs.collection('waNumbers').doc(conv.numberId).get()).data();
  if (!num || num.provider !== 'meta' || !num.phoneNumberId) return json(400, { error: 'Número sem a API oficial configurada.' });
  if (num.status !== 'conectado') {
    await msgRef.update({ status: 'erro', error: `O número ${num.label} está desligado no CRM. Conecte em Configurações → WhatsApp.` });
    return json(200, { status: 'erro' });
  }

  try {
    const waId = await sendText(num.phoneNumberId, conv.waTo || conv.phone, msg.text);
    const batch = fs.batch();
    batch.update(msgRef, { status: 'enviada', ...(waId ? { waId } : {}) });
    if (waId) batch.set(fs.collection('waIndex').doc(waId), { path: msgRef.path });
    await batch.commit();
    return json(200, { status: 'enviada' });
  } catch (e) {
    const error = friendlyError(e);
    await msgRef.update({ status: 'erro', error });
    return json(200, { status: 'erro', error });
  }
};
