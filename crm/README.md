# Zardo CRM

CRM de vendas da Zardo Esquadrias: funil Kanban, contatos, negócios com jornada,
tarefas e relatórios.

## Como rodar

Precisa de Node.js 20 ou mais novo.

```bash
cd crm
npm install
npm run dev      # abre em http://localhost:5173
```

Para gerar a versão de publicação: `npm run build` (sai em `crm/dist/`, pode ser
hospedada em qualquer servidor de arquivos estáticos).

## O que tem nesta versão

- **Conversas (WhatsApp)**: caixa de entrada com vários números conectados por
  QR Code, filtros *sem resposta* / *aguardando cliente*, tempo de espera,
  atendente por conversa, respostas rápidas, confirmação de entrega e leitura.
  Cliente novo vira contato e negócio automaticamente no funil escolhido para
  o número. Precisa do servidor em `whatsapp-ponte/` (veja o README de lá).
- **Funil Kanban** com vários funis (Vendas e Assistência Técnica já criados):
  arrastar e soltar entre etapas, total por etapa, busca, filtro por responsável,
  selo de "parado há X dias" e de tarefa atrasada.
- **Negócio**: valor, contato, responsável, etiquetas, origem, canal e UTM
  (fonte, meio, campanha, conteúdo, termo), notas, tarefas, botão de WhatsApp,
  ganho/perdido com motivo da perda, e **jornada** (cada etapa por onde passou,
  quando, quem moveu e quantos dias ficou).
- **Contatos** com busca, histórico de negócios e exportação CSV.
- **Tarefas**: atrasadas, hoje, próximas e concluídas; gestor vê a equipe.
- **Relatórios**: vendas, ticket médio, conversão, perdidos, carteira aberta,
  ciclo médio de venda, vendas por mês, funil por etapa, canal de origem,
  motivos de perda e ranking da equipe.
- **Permissões**: gestor vê tudo e acessa Configurações; vendedor vê só os
  próprios negócios e os sem responsável.
- **Configurações**: funis e etapas (criar, renomear, reordenar, tipo
  ganho/perdido), equipe, motivos de perda, origens, backup e restauração.

## Onde ficam os dados

O CRM tem dois modos:

- **Nuvem (Firebase)**: login com e-mail e senha, dados compartilhados pela
  equipe em tempo real. Ativado quando o arquivo `.env` tem a configuração do
  Firebase (veja abaixo).
- **Local**: sem `.env`, os dados ficam no navegador de quem usa, com dados
  fictícios de demonstração. Bom para experimentar.

## Ligar ao Firebase

1. Em https://console.firebase.google.com crie um projeto (ex.: `zardo-crm`).
2. **Authentication → Método de login**: ative **E-mail/senha**.
3. **Firestore Database → Criar banco de dados**: modo de produção, região
   `southamerica-east1` (São Paulo).
4. **Firestore → Regras**: cole o conteúdo de `firestore.rules` e publique.
5. **Configurações do projeto → Seus apps → Web (`</>`)**: registre o app e
   copie os valores de `firebaseConfig` para um arquivo `.env` (modelo em
   `.env.example`).
6. `npm run build` e publique a pasta `dist/` (ex.: Firebase Hosting com
   `npx firebase-tools deploy`).

**Primeiro acesso:** a primeira pessoa a clicar em *Criar conta* vira
**gestor**. Faça isso logo após publicar. As próximas contas ficam
"aguardando liberação" até o gestor marcar **Ativo** em
*Configurações → Equipe* (e escolher se é gestor ou vendedor).

**Levar dados do modo local para a nuvem:** no modo local, *Configurações →
Baixar backup*; na nuvem, como gestor, *Configurações → Importar dados*. Os
responsáveis são ligados pelo e-mail de quem já tem conta.

### Segurança (firestore.rules)

- Só contas liberadas pelo gestor leem ou gravam dados.
- Vendedor só lê e altera os próprios negócios e os sem responsável, e só as
  próprias tarefas; não altera funis, etapas, equipe nem o próprio papel.
- Contatos, notas e jornada são visíveis a toda a equipe ativa.

### Testar sem um projeto real (emulador)

```bash
npx firebase-tools emulators:start --only auth,firestore --project demo-zardo
npm run dev:emulador
```

## Próximas etapas

1. WhatsApp: ver fotos, áudios e documentos dentro do CRM e enviar arquivos.
2. Importação dos dados atuais (planilha CSV exportada do CRM atual).

## Estrutura

```
src/
  types.ts        modelo de dados
  store.ts        leitura/escrita e permissões (modo local e nuvem)
  cloud.ts        sincronização com o Firebase (login, leituras em tempo real, gravação)
  firebase.ts     configuração do Firebase (lida do .env)
  seed.ts         dados de demonstração
  pages/          Funil, Contatos, Tarefas, Relatórios, Configurações, Login
  components/     card do negócio, contato, motivo de perda, componentes base
  pages/Conversas.tsx  caixa de entrada do WhatsApp
  whatsapp.ts     regras do lead automático (modo demonstração)
whatsapp-ponte/   servidor que liga a Evolution API (WhatsApp) ao Firebase
firestore.rules   regras de segurança do banco
firebase.json     configuração do Firebase CLI (regras, hosting, emulador)
```
