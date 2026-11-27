// Conversão dos dados do WhatsApp (Evolution API / Baileys) para o formato do CRM.

/** Igual a phoneKey() do CRM (src/utils.ts): 55 + DDD + número, com o 9 dos celulares. */
export function phoneKey(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = d.replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (d.startsWith('55') && d.length === 12 && '6789'.includes(d[4])) d = d.slice(0, 4) + '9' + d.slice(4);
  return d;
}

/** "5551999999999@s.whatsapp.net" → "5551999999999"; grupos, status e canais → null */
export function jidToPhone(jid) {
  if (!jid || typeof jid !== 'string') return null;
  if (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@c.us')) return null;
  return jid.split('@')[0].split(':')[0];
}

/** Igual a previewText() do CRM (src/whatsapp.ts). */
export function previewText(type, text, fileName) {
  const icon = {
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

/** Extrai tipo, texto e nome de arquivo do objeto "message" do WhatsApp. */
export function parseContent(message) {
  let m = message ?? {};
  // mensagens temporárias / visualização única vêm embrulhadas
  for (const wrap of ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage', 'editedMessage']) {
    if (m[wrap]?.message) m = m[wrap].message;
  }
  if (typeof m.conversation === 'string') return { type: 'texto', text: m.conversation };
  if (m.extendedTextMessage) return { type: 'texto', text: m.extendedTextMessage.text ?? '' };
  if (m.imageMessage) return { type: 'imagem', text: m.imageMessage.caption ?? '' };
  if (m.videoMessage) return { type: 'video', text: m.videoMessage.caption ?? '' };
  if (m.audioMessage) return { type: 'audio', text: '' };
  if (m.documentMessage) return { type: 'documento', text: m.documentMessage.caption ?? '', fileName: m.documentMessage.fileName ?? m.documentMessage.title ?? '' };
  if (m.stickerMessage) return { type: 'figurinha', text: '' };
  if (m.locationMessage || m.liveLocationMessage) {
    const l = m.locationMessage ?? m.liveLocationMessage;
    const name = [l.name, l.address].filter(Boolean).join(' – ');
    return { type: 'localizacao', text: name || `https://maps.google.com/?q=${l.degreesLatitude},${l.degreesLongitude}` };
  }
  if (m.contactMessage || m.contactsArrayMessage) return { type: 'contato', text: m.contactMessage?.displayName ?? '' };
  if (m.buttonsResponseMessage) return { type: 'texto', text: m.buttonsResponseMessage.selectedDisplayText ?? '' };
  if (m.listResponseMessage) return { type: 'texto', text: m.listResponseMessage.title ?? '' };
  if (m.reactionMessage || m.protocolMessage || m.senderKeyDistributionMessage) return null; // reações, apagadas etc.: ignorar
  return { type: 'outro', text: '' };
}

/** Status de entrega da Evolution/Baileys → status do CRM. */
export function mapAck(status) {
  const s = typeof status === 'string' ? status.toUpperCase() : status;
  if (s === 'SERVER_ACK' || s === 2) return 'enviada';
  if (s === 'DELIVERY_ACK' || s === 3) return 'entregue';
  if (s === 'READ' || s === 'PLAYED' || s === 4 || s === 5) return 'lida';
  if (s === 'ERROR' || s === 0) return 'erro';
  return null;
}

export function toIso(ts) {
  const n = Number(typeof ts === 'object' && ts !== null ? ts.low ?? ts : ts);
  if (!n) return new Date().toISOString();
  return new Date(n < 1e12 ? n * 1000 : n).toISOString();
}
