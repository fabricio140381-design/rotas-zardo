// API oficial do WhatsApp (WhatsApp Cloud API, da Meta).
import { createHmac, timingSafeEqual } from 'node:crypto';

const BASE = () => (process.env.META_GRAPH_URL || 'https://graph.facebook.com/v23.0').replace(/\/$/, '');

function token() {
  const t = process.env.META_TOKEN;
  if (!t) throw new Error('Falta a variável META_TOKEN no Netlify.');
  return t;
}

/** Confere a assinatura X-Hub-Signature-256 que a Meta manda em cada webhook. */
export function validSignature(rawBody, header) {
  const secret = process.env.META_APP_SECRET;
  if (!secret) return false;
  const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(header || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

export class MetaError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function graph(method, path, body) {
  const res = await fetch(BASE() + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error || {};
    throw new MetaError(e.error_data?.details || e.message || `Erro ${res.status} da Meta`, e.code, res.status);
  }
  return data;
}

export async function sendText(phoneNumberId, to, text) {
  const data = await graph('POST', `/${encodeURIComponent(phoneNumberId)}/messages`, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: false, body: text },
  });
  return data.messages?.[0]?.id ?? null;
}

export async function numberInfo(phoneNumberId) {
  return graph('GET', `/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`);
}

/** Mensagem de erro da Meta em português, para mostrar no chat. */
export function friendlyError(e) {
  const code = Number(e?.code);
  if (code === 131047) return 'Passaram mais de 24h desde a última mensagem do cliente. O WhatsApp só permite enviar um modelo aprovado.';
  if (code === 131030) return 'Número de teste: cadastre este celular na lista "Para" do painel da Meta.';
  if (code === 131026) return 'O WhatsApp não conseguiu entregar: o número pode não ter WhatsApp.';
  if (code === 190) return 'O token da Meta expirou ou é inválido. Atualize META_TOKEN no Netlify.';
  if (code === 100 || code === 33) return 'Phone Number ID inválido ou sem permissão.';
  if (code === 131056) return 'Muitas mensagens para este cliente em pouco tempo. Aguarde um pouco.';
  return 'O WhatsApp recusou o envio: ' + (e?.message || 'erro desconhecido');
}

/** Conteúdo de uma mensagem recebida (formato da Cloud API) → formato do CRM. */
export function parseMetaMessage(m) {
  switch (m.type) {
    case 'text':
      return { type: 'texto', text: m.text?.body ?? '' };
    case 'image':
      return { type: 'imagem', text: m.image?.caption ?? '' };
    case 'video':
      return { type: 'video', text: m.video?.caption ?? '' };
    case 'audio':
      return { type: 'audio', text: '' };
    case 'document':
      return { type: 'documento', text: m.document?.caption ?? '', fileName: m.document?.filename ?? '' };
    case 'sticker':
      return { type: 'figurinha', text: '' };
    case 'location': {
      const l = m.location ?? {};
      const name = [l.name, l.address].filter(Boolean).join(' – ');
      return { type: 'localizacao', text: name || `https://maps.google.com/?q=${l.latitude},${l.longitude}` };
    }
    case 'contacts':
      return { type: 'contato', text: m.contacts?.[0]?.name?.formatted_name ?? '' };
    case 'button':
      return { type: 'texto', text: m.button?.text ?? '' };
    case 'interactive':
      return { type: 'texto', text: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '' };
    case 'reaction':
      return null;
    default:
      return { type: 'outro', text: '' };
  }
}

const ORDER = ['pendente', 'enviada', 'entregue', 'lida'];
export function mapStatus(s) {
  return { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'erro' }[s] ?? null;
}
export function isForward(from, to) {
  if (to === 'erro') return from !== 'lida';
  return ORDER.indexOf(to) > ORDER.indexOf(from);
}
