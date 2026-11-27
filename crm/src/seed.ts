import type { Channel, DB, Deal, Stage, StageEvent, Task, Note, Contact, User, Pipeline, WaNumber, Conversation, Message } from './types';
import { phoneKey, uid } from './utils';

/** Dados de demonstração (fictícios) para experimentar o sistema. */
export function emptyDb(): DB {
  return {
    version: 1,
    users: [],
    pipelines: [],
    stages: [],
    contacts: [],
    deals: [],
    notes: [],
    tasks: [],
    events: [],
    waNumbers: [],
    conversations: [],
    messages: [],
    settings: {
      lossReasons: ['Preço', 'Prazo de entrega', 'Fechou com concorrente', 'Desistiu da obra', 'Sem retorno', 'Fora da área de atendimento'],
      origins: ['WhatsApp', 'Site', 'Instagram', 'Indicação', 'Loja/Showroom', 'Telefone', 'Arquiteto parceiro'],
      quickReplies: [
        'Olá! Obrigado por falar com a Zardo Esquadrias. Como posso ajudar?',
        'Pode me passar as medidas aproximadas dos vãos (largura x altura)?',
        'Podemos agendar uma visita técnica para medição. Qual o melhor dia e horário?',
        'Qual o endereço da obra?',
        'Segue o orçamento. Qualquer dúvida, estou à disposição!',
      ],
    },
  };
}

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function demoDb(): DB {
  const db = emptyDb();
  const rand = rng(42);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
  const DAY = 86_400_000;
  const now = Date.now();
  const ago = (days: number) => new Date(now - days * DAY - Math.floor(rand() * 8) * 3_600_000).toISOString();

  const users: User[] = [
    { id: uid(), name: 'Gestor Zardo', email: 'gestor@zardo.com.br', role: 'gestor', active: true },
    { id: uid(), name: 'Ana Comercial', email: 'ana@zardo.com.br', role: 'vendedor', active: true },
    { id: uid(), name: 'Bruno Comercial', email: 'bruno@zardo.com.br', role: 'vendedor', active: true },
    { id: uid(), name: 'Assistência Técnica', email: 'assistencia@zardo.com.br', role: 'vendedor', active: true },
  ];
  db.users = users;
  const sellers = users.slice(1, 3);

  const vendas: Pipeline = { id: uid(), name: 'Vendas', order: 0 };
  const assist: Pipeline = { id: uid(), name: 'Assistência Técnica', order: 1 };
  db.pipelines = [vendas, assist];

  const mk = (p: Pipeline, names: [string, Stage['kind']][]): Stage[] =>
    names.map(([name, kind], i) => ({ id: uid(), pipelineId: p.id, name, order: i, kind }));
  const vStages = mk(vendas, [
    ['Novo lead', 'aberta'],
    ['Qualificado', 'aberta'],
    ['Visita técnica / medição', 'aberta'],
    ['Orçamento enviado', 'aberta'],
    ['Negociação', 'aberta'],
    ['Venda fechada', 'ganho'],
    ['Perdido', 'perdido'],
  ]);
  const aStages = mk(assist, [
    ['Novo chamado', 'aberta'],
    ['Em atendimento', 'aberta'],
    ['Visita agendada', 'aberta'],
    ['Finalizado', 'ganho'],
    ['Cancelado', 'perdido'],
  ]);
  db.stages = [...vStages, ...aStages];

  const first = ['Carla', 'Diego', 'Elisa', 'Fábio', 'Gabriela', 'Heitor', 'Isabela', 'João', 'Karina', 'Leonardo', 'Mariana', 'Nelson', 'Olívia', 'Paulo', 'Renata', 'Sérgio', 'Tatiane', 'Vítor', 'Yasmin', 'Rodrigo', 'Patrícia', 'Marcelo', 'Luana', 'Otávio'];
  const last = ['Almeida', 'Becker', 'Costa', 'Dias', 'Esteves', 'Ferraz', 'Gomes', 'Hoffmann', 'Lima', 'Moraes', 'Nunes', 'Oliveira', 'Prado', 'Ribeiro', 'Schmidt', 'Teixeira'];
  const cities = ['Porto Alegre', 'Canoas', 'Novo Hamburgo', 'Gramado', 'Caxias do Sul', 'São Leopoldo'];
  const products = ['Janelas de alumínio', 'Porta pivotante', 'Esquadrias da casa toda', 'Fachada em pele de vidro', 'Portas de correr', 'Box e guarda-corpo', 'Janelas acústicas'];
  const channels: Channel[] = ['google_ads', 'meta_ads', 'organico', 'indicacao', 'organico', 'meta_ads'];
  const tagsPool = ['Quente', 'Morno', 'Frio', 'Arquiteto', 'Obra nova', 'Reforma', 'Aguardando retorno'];

  const contacts: Contact[] = [];
  for (let i = 0; i < 40; i++) {
    const name = `${pick(first)} ${pick(last)}`;
    contacts.push({
      id: uid(),
      name,
      phone: `(51) 9${Math.floor(1000 + rand() * 8999)}-${Math.floor(1000 + rand() * 8999)}`,
      email: `${name.split(' ')[0]!.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}@exemplo.com`,
      company: rand() < 0.25 ? `${pick(last)} Arquitetura` : '',
      city: pick(cities),
      notes: '',
      createdAt: ago(120),
    });
  }
  db.contacts = contacts;

  const deals: Deal[] = [];
  const events: StageEvent[] = [];
  const notes: Note[] = [];
  const tasks: Task[] = [];

  const makeDeal = (pipeline: Pipeline, stages: Stage[], i: number, isAssist: boolean) => {
    const contact = contacts[i % contacts.length]!;
    const owner = isAssist ? users[3]! : pick(sellers);
    const ageDays = Math.floor(rand() * 110);
    const createdAt = ago(ageDays);
    const roll = rand();
    const open = stages.filter((s) => s.kind === 'aberta');
    const won = stages.find((s) => s.kind === 'ganho')!;
    const lost = stages.find((s) => s.kind === 'perdido')!;
    let finalStage: Stage;
    if (roll < 0.25) finalStage = won;
    else if (roll < 0.42) finalStage = lost;
    else finalStage = open[Math.min(open.length - 1, Math.floor(rand() * open.length))]!;

    // jornada: passa pelas etapas abertas até a final
    const path: Stage[] = [];
    const lastOpenIdx = finalStage.kind === 'aberta' ? open.indexOf(finalStage) : Math.floor(rand() * open.length);
    for (let k = 0; k <= lastOpenIdx; k++) path.push(open[k]!);
    if (finalStage.kind !== 'aberta') path.push(finalStage);

    const dealId = uid();
    const span = Math.max(1, ageDays);
    let prev: string | null = null;
    let t = new Date(createdAt).getTime();
    path.forEach((st, idx) => {
      if (idx > 0) t += Math.floor((span / path.length) * DAY * (0.4 + rand() * 0.6));
      const at = new Date(Math.min(t, now)).toISOString();
      events.push({ id: uid(), dealId, fromStageId: prev, toStageId: st.id, byUserId: owner.id, at });
      prev = st.id;
    });
    const stageChangedAt = events[events.length - 1]!.at;
    const channel = isAssist ? 'organico' : pick(channels);
    const value = isAssist ? (rand() < 0.5 ? 0 : Math.round(300 + rand() * 2500)) : Math.round((4 + rand() * 90) * 1000 / 10) * 10;

    deals.push({
      id: dealId,
      title: isAssist ? `${contact.name} – ${pick(['Ajuste de janela', 'Troca de vedação', 'Regulagem de porta', 'Vidro trincado', 'Infiltração'])}` : `${contact.name} – ${pick(products)}`,
      contactId: contact.id,
      pipelineId: pipeline.id,
      stageId: finalStage.id,
      value,
      ownerId: owner.id,
      status: finalStage.kind === 'aberta' ? 'aberto' : finalStage.kind === 'ganho' ? 'ganho' : 'perdido',
      tags: rand() < 0.6 ? [pick(tagsPool)] : [],
      origin: isAssist ? 'WhatsApp' : channel === 'indicacao' ? 'Indicação' : pick(['WhatsApp', 'Site', 'Instagram', 'WhatsApp']),
      channel,
      utm:
        channel === 'google_ads'
          ? { source: 'google', medium: 'cpc', campaign: pick(['search_institucional', 'search_esquadrias']), content: '', term: 'esquadrias aluminio' }
          : channel === 'meta_ads'
            ? { source: 'ig', medium: 'paid_social', campaign: pick(['reels_portas', 'carrossel_obras']), content: '', term: '' }
            : { source: '', medium: '', campaign: '', content: '', term: '' },
      lossReason: finalStage.kind === 'perdido' ? pick(db.settings.lossReasons) : '',
      createdAt,
      updatedAt: stageChangedAt,
      stageChangedAt,
      closedAt: finalStage.kind === 'aberta' ? null : stageChangedAt,
    });

    if (rand() < 0.5) {
      notes.push({ id: uid(), dealId, authorId: owner.id, text: pick(['Cliente pediu orçamento com vidro temperado.', 'Retornar após a visita do arquiteto.', 'Prefere contato pelo WhatsApp à tarde.', 'Medição feita, aguardando aprovação.']), createdAt: stageChangedAt });
    }
    if (finalStage.kind === 'aberta' && rand() < 0.7) {
      const offset = Math.floor(rand() * 10) - 4; // algumas atrasadas, algumas futuras
      const due = new Date(now + offset * DAY);
      due.setHours(9 + Math.floor(rand() * 8), 0, 0, 0);
      tasks.push({ id: uid(), dealId, ownerId: owner.id, title: pick(['Ligar para o cliente', 'Enviar orçamento', 'Confirmar visita técnica', 'Follow-up do orçamento', 'Enviar fotos de obras']), dueAt: due.toISOString(), doneAt: null, createdAt: stageChangedAt });
    }
  };

  for (let i = 0; i < 46; i++) makeDeal(vendas, vStages, i, false);
  for (let i = 0; i < 14; i++) makeDeal(assist, aStages, i + 20, true);

  db.deals = deals;
  db.events = events;
  db.notes = notes;
  db.tasks = tasks;
  for (const c of contacts) c.phoneKey = phoneKey(c.phone);

  // WhatsApp: dois números conectados (simulados) e algumas conversas
  const t = new Date().toISOString();
  const waVendas: WaNumber = { id: uid(), label: 'Vendas', instance: 'zardo-vendas', phone: '5551999990001', status: 'conectado', qr: null, pipelineId: vendas.id, stageId: vStages[0]!.id, defaultOwnerId: null, command: null, updatedAt: t };
  const waAssist: WaNumber = { id: uid(), label: 'Assistência', instance: 'zardo-assistencia', phone: '5551999990002', status: 'conectado', qr: null, pipelineId: assist.id, stageId: aStages[0]!.id, defaultOwnerId: users[3]!.id, command: null, updatedAt: t };
  db.waNumbers = [waVendas, waAssist];

  const scripts: { num: WaNumber; lines: [('in' | 'out'), string][]; minutesAgo: number }[] = [
    { num: waVendas, minutesAgo: 6, lines: [['in', 'Boa tarde! Vi as fotos de vocês no Instagram. Fazem janela de correr em alumínio preto?'], ['in', 'É para uma casa nova em Canoas, umas 8 janelas.']] },
    { num: waVendas, minutesAgo: 35, lines: [['in', 'Olá, gostaria de um orçamento de porta pivotante.'], ['out', 'Olá! Claro. Qual a medida aproximada do vão?'], ['in', 'Uns 1,20 de largura por 2,60 de altura']] },
    { num: waVendas, minutesAgo: 180, lines: [['in', 'Vocês atendem em Gramado?'], ['out', 'Atendemos sim! Podemos agendar uma visita técnica para medição. Qual o melhor dia?']] },
    { num: waAssist, minutesAgo: 50, lines: [['in', 'Bom dia, a janela do quarto está com a vedação soltando.'], ['in', '[foto]']] },
    { num: waVendas, minutesAgo: 60 * 26, lines: [['in', 'Recebi o orçamento, vou ver com meu marido e te retorno.'], ['out', 'Perfeito! Fico à disposição. Qualquer dúvida é só chamar.']] },
  ];
  const convs: Conversation[] = [];
  const msgs: Message[] = [];
  scripts.forEach((sc, i) => {
    const deal = deals.find((d) => d.pipelineId === sc.num.pipelineId && d.status === 'aberto' && !convs.some((c) => c.dealId === d.id) && deals.indexOf(d) >= i * 3)!;
    const contact = contacts.find((c) => c.id === deal.contactId)!;
    const conv: Conversation = {
      id: uid(),
      numberId: sc.num.id,
      phone: contact.phoneKey!,
      name: contact.name,
      contactId: contact.id,
      dealId: deal.id,
      ownerId: deal.ownerId,
      lastMessageAt: '',
      lastMessageText: '',
      lastFrom: 'cliente',
      unread: 0,
    };
    sc.lines.forEach(([dir, text], k) => {
      const at = new Date(now - (sc.minutesAgo - k * 2) * 60_000).toISOString();
      const isPhoto = text === '[foto]';
      msgs.push({ id: uid(), conversationId: conv.id, direction: dir, type: isPhoto ? 'imagem' : 'texto', text: isPhoto ? '' : text, at, status: dir === 'in' ? 'recebida' : 'lida', authorId: dir === 'out' ? deal.ownerId : null });
      conv.lastMessageAt = at;
      conv.lastMessageText = isPhoto ? '📷 Imagem' : text;
      conv.lastFrom = dir === 'in' ? 'cliente' : 'empresa';
      conv.unread = dir === 'in' ? conv.unread + 1 : 0;
    });
    convs.push(conv);
  });
  db.conversations = convs;
  db.messages = msgs;
  return db;
}

/** Funis e etapas padrão para um banco novo (sem dados de exemplo). */
export function defaultPipelines(): { pipelines: Pipeline[]; stages: Stage[] } {
  const vendas: Pipeline = { id: uid(), name: 'Vendas', order: 0 };
  const assist: Pipeline = { id: uid(), name: 'Assistência Técnica', order: 1 };
  const mk = (p: Pipeline, names: [string, Stage['kind']][]): Stage[] =>
    names.map(([name, kind], i) => ({ id: uid(), pipelineId: p.id, name, order: i, kind }));
  return {
    pipelines: [vendas, assist],
    stages: [
      ...mk(vendas, [
        ['Novo lead', 'aberta'],
        ['Qualificado', 'aberta'],
        ['Visita técnica / medição', 'aberta'],
        ['Orçamento enviado', 'aberta'],
        ['Negociação', 'aberta'],
        ['Venda fechada', 'ganho'],
        ['Perdido', 'perdido'],
      ]),
      ...mk(assist, [
        ['Novo chamado', 'aberta'],
        ['Em atendimento', 'aberta'],
        ['Visita agendada', 'aberta'],
        ['Finalizado', 'ganho'],
        ['Cancelado', 'perdido'],
      ]),
    ],
  };
}
