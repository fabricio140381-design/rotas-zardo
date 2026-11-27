// Cliente da Evolution API (v2). Só as chamadas que a ponte usa.

const EVENTS = ['QRCODE_UPDATED', 'CONNECTION_UPDATE', 'MESSAGES_UPSERT', 'MESSAGES_UPDATE'];

export function evolutionClient({ baseUrl, apiKey, webhookUrl, fetchImpl = fetch }) {
  const base = baseUrl.replace(/\/$/, '');

  async function call(method, path, body) {
    const res = await fetchImpl(base + path, {
      method,
      headers: { apikey: apiKey, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const msg = data?.response?.message ?? data?.message ?? data?.error ?? text;
      const err = new Error(`Evolution API ${method} ${path}: ${res.status} ${Array.isArray(msg) ? msg.join('; ') : msg}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const webhook = { enabled: true, url: webhookUrl, byEvents: false, base64: false, events: EVENTS };

  return {
    /** Cria a instância (ou reaproveita a existente) e devolve o QR Code em base64, se houver. */
    async connect(instance) {
      try {
        const created = await call('POST', '/instance/create', {
          instanceName: instance,
          integration: 'WHATSAPP-BAILEYS',
          qrcode: true,
          webhook,
        });
        const qr = created?.qrcode?.base64;
        if (qr) return { qr };
      } catch (e) {
        // 403/409: o nome já existe; segue para reconectar
        if (e.status !== 403 && e.status !== 409 && e.status !== 400) throw e;
        await call('POST', `/webhook/set/${encodeURIComponent(instance)}`, { webhook });
      }
      const res = await call('GET', `/instance/connect/${encodeURIComponent(instance)}`);
      return { qr: res?.base64 ?? null, state: res?.instance?.state ?? null };
    },

    async state(instance) {
      const res = await call('GET', `/instance/connectionState/${encodeURIComponent(instance)}`);
      return res?.instance?.state ?? res?.state ?? null;
    },

    async logout(instance) {
      try {
        await call('DELETE', `/instance/logout/${encodeURIComponent(instance)}`);
      } catch (e) {
        if (e.status !== 404 && e.status !== 400) throw e;
      }
    },

    /** Envia texto e devolve o id da mensagem no WhatsApp. */
    async sendText(instance, number, text) {
      const res = await call('POST', `/message/sendText/${encodeURIComponent(instance)}`, { number, text });
      return res?.key?.id ?? null;
    },
  };
}
