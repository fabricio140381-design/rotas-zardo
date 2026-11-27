// Servidor da ponte: recebe os webhooks da Evolution API e liga a ponte ao Firestore.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createBridge } from './bridge.mjs';
import { evolutionClient } from './evolution.mjs';

function env(name, fallback) {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') {
    console.error(`Falta a variável de ambiente ${name} (veja .env.example).`);
    process.exit(1);
  }
  return v;
}

const PORT = Number(process.env.PORT ?? 3000);
const TOKEN = env('WEBHOOK_TOKEN');
const PROJECT_ID = env('FIREBASE_PROJECT_ID');
const PUBLIC_URL = env('PONTE_URL', `http://ponte:${PORT}`);

initializeApp(process.env.FIRESTORE_EMULATOR_HOST ? { projectId: PROJECT_ID } : { projectId: PROJECT_ID, credential: applicationDefault() });
const db = getFirestore();

const evolution = evolutionClient({
  baseUrl: env('EVOLUTION_URL', 'http://evolution:8080'),
  apiKey: env('EVOLUTION_API_KEY'),
  webhookUrl: `${PUBLIC_URL.replace(/\/$/, '')}/webhook/${TOKEN}`,
});

const bridge = createBridge({ db, evolution });
bridge.start();
setTimeout(() => bridge.syncStates().catch((e) => console.error('[ponte] sincronização inicial:', e.message)), 3000);
// confere conexões e fila de envio a cada 2 minutos
setInterval(() => bridge.syncStates().catch(() => {}), 120_000);

const prefix = Buffer.from(`/webhook/${TOKEN}`);
/** aceita /webhook/TOKEN e /webhook/TOKEN/<evento>, comparando o token em tempo constante */
function validPath(url) {
  const path = Buffer.from((url ?? '').split('?')[0]);
  if (path.length < prefix.length) return false;
  if (!timingSafeEqual(path.subarray(0, prefix.length), prefix)) return false;
  return path.length === prefix.length || path[prefix.length] === 0x2f; // "/"
}

http
  .createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/saude') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
      return;
    }
    if (req.method !== 'POST' || !validPath(req.url)) {
      res.writeHead(404).end();
      return;
    }
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 5_000_000) req.destroy();
    });
    req.on('end', () => {
      // responde logo; a Evolution não precisa esperar o Firestore
      res.writeHead(200).end('ok');
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return;
      }
      bridge.onWebhook(body).catch((e) => console.error('[ponte] webhook:', e.message));
    });
  })
  .listen(PORT, () => console.log(`[ponte] ouvindo na porta ${PORT}`));
