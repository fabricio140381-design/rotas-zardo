import type { Contact, Conversation, DB, Deal, Message, MessageType } from './types';
import { phoneKey, uid } from './utils';

/** Texto curto para a lista de conversas. */
export function previewText(type: MessageType, text: string, fileName?: string): string {
  const icon: Record<MessageType, string> = {
    texto: '',
    imagem: '📷 Imagem',
    audio: '🎤 Áudio',
    video: '🎬 Vídeo',
    documento: '📄 ' + (fileName || 'Documento'),
    figurinha: '🖼️ Figurinha',
    localizacao: '📍 Localização',
    contato: '👤 Contato',
    outro: 'Mensagem',
  };
  if (type === 'texto') return text;
  return text ? `${icon[type]}: ${text}` : icon[type];
}

export interface Inbound {
  numberId: string;
  phone: string;
  name: string;
  type: MessageType;
  text: string;
  fileName?: string;
  at: string;
  waId?: string;
  /** true quando a mensagem foi enviada pelo celular da empresa */
  fromMe?: boolean;
}

/**
 * Registra uma mensagem recebida (modo local; na nuvem a ponte faz o mesmo).
 * Cliente novo: cria contato e negócio no funil configurado para o número.
 * Cliente conhecido: liga ao negócio aberto dele naquele funil, ou abre um novo.
 */
export function applyInbound(db: DB, m: Inbound, systemUserId: string): DB {
  const num = db.waNumbers.find((n) => n.id === m.numberId);
  if (!num) return db;
  const key = phoneKey(m.phone);
  let contacts = db.contacts;
  let deals = db.deals;
  let events = db.events;
  let conversations = db.conversations;

  let conv = conversations.find((c) => c.numberId === num.id && c.phone === key);
  let contact: Contact | undefined = conv?.contactId ? contacts.find((c) => c.id === conv!.contactId) : contacts.find((c) => (c.phoneKey || phoneKey(c.phone)) === key);
  if (!contact && !m.fromMe) {
    contact = { id: uid(), name: m.name || key, phone: key, phoneKey: key, email: '', company: '', city: '', notes: '', createdAt: m.at };
    contacts = [contact, ...contacts];
  }

  let deal: Deal | undefined = conv?.dealId ? deals.find((d) => d.id === conv!.dealId && d.status === 'aberto') : undefined;
  if (!deal && contact) deal = deals.find((d) => d.contactId === contact!.id && d.pipelineId === num.pipelineId && d.status === 'aberto');
  if (!deal && contact && !m.fromMe) {
    const stage = db.stages.find((s) => s.id === num.stageId) ?? db.stages.find((s) => s.pipelineId === num.pipelineId && s.kind === 'aberta');
    if (stage) {
      deal = {
        id: uid(),
        title: contact.name,
        contactId: contact.id,
        pipelineId: stage.pipelineId,
        stageId: stage.id,
        value: 0,
        ownerId: num.defaultOwnerId,
        status: 'aberto',
        tags: [],
        origin: 'WhatsApp',
        channel: 'organico',
        utm: { source: 'whatsapp', medium: num.label, campaign: '', content: '', term: '' },
        lossReason: '',
        createdAt: m.at,
        updatedAt: m.at,
        stageChangedAt: m.at,
        closedAt: null,
      };
      deals = [deal, ...deals];
      events = [...events, { id: uid(), dealId: deal.id, fromStageId: null, toStageId: stage.id, byUserId: systemUserId, at: m.at }];
    }
  }

  const preview = previewText(m.type, m.text, m.fileName);
  if (!conv) {
    conv = {
      id: uid(),
      numberId: num.id,
      phone: key,
      name: contact?.name || m.name || key,
      contactId: contact?.id ?? null,
      dealId: deal?.id ?? null,
      ownerId: deal?.ownerId ?? num.defaultOwnerId,
      lastMessageAt: m.at,
      lastMessageText: preview,
      lastFrom: m.fromMe ? 'empresa' : 'cliente',
      unread: m.fromMe ? 0 : 1,
    };
    conversations = [conv, ...conversations];
  } else {
    const c: Conversation = {
      ...conv,
      contactId: conv.contactId ?? contact?.id ?? null,
      dealId: deal?.id ?? conv.dealId,
      lastMessageAt: m.at,
      lastMessageText: preview,
      lastFrom: m.fromMe ? 'empresa' : 'cliente',
      unread: m.fromMe ? 0 : conv.unread + 1,
    };
    conversations = conversations.map((x) => (x.id === c.id ? c : x));
    conv = c;
  }

  const msg: Message = {
    id: uid(),
    conversationId: conv.id,
    direction: m.fromMe ? 'out' : 'in',
    type: m.type,
    text: m.text,
    fileName: m.fileName,
    at: m.at,
    status: m.fromMe ? 'enviada' : 'recebida',
    authorId: null,
    waId: m.waId,
  };
  return { ...db, contacts, deals, events, conversations, messages: [...db.messages, msg] };
}
