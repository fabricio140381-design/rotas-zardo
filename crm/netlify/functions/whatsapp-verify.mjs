// Confere se o Phone Number ID cadastrado no CRM funciona com o token da Meta
// e marca o número como conectado. Só o gestor pode chamar.
import { db, json, requireUser } from './_lib/admin.mjs';
import { numberInfo, friendlyError } from './_lib/meta.mjs';
import { phoneKey } from '../../whatsapp-ponte/src/parse.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  let user;
  try {
    user = await requireUser(req);
  } catch (e) {
    return json(e.status ?? 401, { error: e.message });
  }
  if (user.role !== 'gestor') return json(403, { error: 'Só o gestor configura números.' });
  const { numberId, action } = await req.json().catch(() => ({}));
  const ref = db().collection('waNumbers').doc(String(numberId || '-'));
  const num = (await ref.get()).data();
  const now = new Date().toISOString();
  if (num && action === 'desligar') {
    await ref.update({ status: 'desconectado', updatedAt: now });
    return json(200, { ok: true });
  }
  if (!num || !num.phoneNumberId) return json(400, { error: 'Informe o Phone Number ID.' });

  try {
    const info = await numberInfo(num.phoneNumberId);
    await ref.update({ status: 'conectado', phone: phoneKey(info.display_phone_number ?? ''), qr: null, command: null, updatedAt: now });
    return json(200, { ok: true, phone: info.display_phone_number, name: info.verified_name });
  } catch (e) {
    await ref.update({ status: 'desconectado', updatedAt: now });
    return json(200, { ok: false, error: friendlyError(e) });
  }
};
