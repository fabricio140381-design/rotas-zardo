# Ponte do WhatsApp (Zardo CRM)

Liga os números de WhatsApp da Zardo ao CRM, por QR Code, usando a
[Evolution API](https://doc.evolution-api.com) (gratuita, código aberto).

```
Celular (WhatsApp) ⇄ Evolution API ⇄ ponte ⇄ Firebase (Firestore) ⇄ CRM no navegador
```

- **Recebe**: mensagens de clientes viram conversas no CRM. Telefone novo
  vira contato e negócio no funil configurado para o número.
- **Envia**: o que a equipe escreve no CRM entra numa fila e a ponte entrega
  pelo WhatsApp. Se o número estiver desconectado, a mensagem espera e sai
  quando ele reconectar.
- **Conecta**: o gestor clica em *Conectar* no CRM (Configurações → WhatsApp)
  e o QR Code aparece na tela; é só ler com o celular.
- **Confirmações**: enviada ✓, entregue ✓✓, lida ✓✓ azul.
- Mensagens mandadas direto pelo celular também aparecem no CRM.
- Grupos e status são ignorados.

## Atenção

A conexão por QR Code **não é oficial**. O WhatsApp pode bloquear números que
enviam muitas mensagens em massa ou recebem muitas denúncias. Use para
atendimento (responder clientes), não para disparos.

Nesta versão, fotos, áudios, vídeos e documentos aparecem no CRM como aviso
("📷 Imagem", "🎤 Áudio"…, com a legenda quando houver); o arquivo em si se
abre no celular. O CRM envia só texto.

## Instalar num servidor

Precisa de um servidor Linux ligado 24 h com Docker (ex.: uma VPS com 2 GB de
memória; Hostinger, Contabo, DigitalOcean, Hetzner…).

1. **Chave do Firebase**: Console do Firebase → Configurações do projeto →
   Contas de serviço → *Gerar nova chave privada*. Salve o arquivo como
   `firebase-service-account.json` nesta pasta, no servidor. Guarde-o como
   uma senha: ele dá acesso total ao banco.
2. `cp .env.example .env` e preencha (gere as senhas com `openssl rand -hex 24`).
3. `docker compose up -d`
4. No CRM, como gestor: Configurações → WhatsApp → adicione os números
   (ex.: "Vendas", "Assistência") → *Conectar* → leia o QR Code com o celular
   de cada número (WhatsApp → Aparelhos conectados → Conectar um aparelho).

Para ver o que está acontecendo: `docker compose logs -f ponte`.

A Evolution API não fica exposta na internet: só a ponte fala com ela, dentro
do servidor. A ponte também não precisa de porta aberta.

## Desenvolvimento

`npm install` e `npm start` com as variáveis do `.env.example` mais
`EVOLUTION_URL` e `PONTE_URL`. Para testar sem WhatsApp real, aponte
`FIRESTORE_EMULATOR_HOST` para o emulador do Firebase.
