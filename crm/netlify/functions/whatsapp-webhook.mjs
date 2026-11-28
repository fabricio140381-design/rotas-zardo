// Webhook da API oficial do WhatsApp (Meta).
// URL para cadastrar no painel da Meta: https://SEU-SITE.netlify.app/.netlify/functions/whatsapp-webhook
// GET: verificação inicial (hub.challenge). POST: mensagens recebidas e status de entrega.
import { db } from './_lib/admin.mjs';
import { isForward, mapStatus, parseMetaMessage, validSignature, friendlyError } from './_lib/meta.mjs';
import { recordMessage } from '../../whatsapp-ponte/src/record.mjs';
import { toIso } from '../../whatsapp-ponte/src/parse.mjs';

export default async (req) => {
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const ok =
      url.searchParams.get('hub.mode') === 'subscribe' &&
      process.env.META_VERIFY_TOKEN &&
      url.searchParams.get('hub.verify_token') === process.env.META_VERIFY_TOKEN;
    return ok ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 }) : new Response('Token de verificação incorreto', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('', { status: 405 });

  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'))) return new Response('Assinatura inválida', { status: 401 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response('', { status: 400 });
  }

  const fs = db();
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages') continue;
      const v = change.value ?? {};
      const pnid = v.metadata?.phone_number_id;
      if (!pnid) continue;
      const found = await fs.collection('waNumbers').where('phoneNumberId', '==', String(pnid)).limit(1).get();
      if (found.empty) {
        console.warn('[whatsapp] número não cadastrado no CRM:', pnid);
        continue;
      }
      const num = found.docs[0].data();
      const names = new Map((v.contacts ?? []).map((c) => [c.wa_id, c.profile?.name ?? '']));

      for (const m of v.messages ?? []) {
        const content = parseMetaMessage(m);
        if (!content) continue;
        await recordMessage(fs, num, {
          phone: m.from,
          name: names.get(m.from) ?? '',
          content,
          fromMe: false,
          waId: m.id,
          at: toIso(m.timestamp),
          waTo: m.from,
        });
      }

      for (const st of v.statuses ?? []) {
        const status = mapStatus(st.status);
        if (!status || !st.id) continue;
        const idx = await fs.collection('waIndex').doc(st.id).get();
        if (!idx.exists) continue;
        const ref = fs.doc(idx.data().path);
        const cur = (await ref.get()).data();
        if (!cur || cur.direction !== 'out' || !isForward(cur.status, status)) continue;
        const patch = { status };
        if (status === 'erro') patch.error = friendlyError(st.errors?.[0] ?? {});
        await ref.update(patch);
      }
    }
  }
  // A Meta reenvia se não receber 200
  return new Response('ok', { status: 200 });
};
