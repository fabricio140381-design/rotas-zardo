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

## O que tem nesta versão (etapa 1)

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

Nesta etapa os dados ficam **no navegador** de quem usa (modo local). Use
*Configurações → Baixar backup* com frequência. Ao abrir pela primeira vez, o
sistema vem com dados fictícios de demonstração; *Restaurar demonstração* volta
a esse estado.

## Próximas etapas

1. **Banco na nuvem (Supabase)** para a equipe compartilhar os dados, com login
   por e-mail e senha. O esquema já está em `supabase/schema.sql`, com as mesmas
   regras de permissão. Toda leitura e escrita passa por `src/store.ts`, que é o
   único arquivo a trocar.
2. **WhatsApp**: caixa de entrada de conversas ligada ao negócio (via API
   oficial do WhatsApp Business ou um provedor), criação automática de lead.
3. Importação dos dados atuais (planilha CSV exportada do CRM atual).

## Estrutura

```
src/
  types.ts        modelo de dados
  store.ts        leitura/escrita e permissões (troca para Supabase aqui)
  seed.ts         dados de demonstração
  pages/          Funil, Contatos, Tarefas, Relatórios, Configurações, Login
  components/     card do negócio, contato, motivo de perda, componentes base
supabase/schema.sql
```
