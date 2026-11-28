export type Role = 'gestor' | 'vendedor';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

export interface Pipeline {
  id: string;
  name: string;
  order: number;
}

/** aberta = etapa de trabalho; ganho/perdido = etapas que fecham o negócio */
export type StageKind = 'aberta' | 'ganho' | 'perdido';

export interface Stage {
  id: string;
  pipelineId: string;
  name: string;
  order: number;
  kind: StageKind;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  /** telefone normalizado (55 + DDD + número) para achar o contato pelo WhatsApp */
  phoneKey?: string;
  email: string;
  company: string;
  city: string;
  notes: string;
  createdAt: string;
}

export type DealStatus = 'aberto' | 'ganho' | 'perdido';

export const CHANNELS = ['google_ads', 'meta_ads', 'organico', 'indicacao', 'outro'] as const;
export type Channel = (typeof CHANNELS)[number];

export interface Utm {
  source: string;
  medium: string;
  campaign: string;
  content: string;
  term: string;
}

export interface Deal {
  id: string;
  title: string;
  contactId: string | null;
  pipelineId: string;
  stageId: string;
  value: number;
  ownerId: string | null;
  status: DealStatus;
  tags: string[];
  origin: string;
  channel: Channel;
  utm: Utm;
  lossReason: string;
  createdAt: string;
  updatedAt: string;
  stageChangedAt: string;
  closedAt: string | null;
}

export interface Note {
  id: string;
  dealId: string;
  authorId: string;
  text: string;
  createdAt: string;
}

export interface Task {
  id: string;
  dealId: string | null;
  ownerId: string;
  title: string;
  dueAt: string;
  doneAt: string | null;
  createdAt: string;
}

/** Um passo da jornada: o negócio entrou numa etapa */
export interface StageEvent {
  id: string;
  dealId: string;
  fromStageId: string | null;
  toStageId: string;
  byUserId: string;
  at: string;
}

// ---------- WhatsApp ----------
export type WaStatus = 'desconectado' | 'aguardando_qr' | 'conectado';

/** Um número de WhatsApp da empresa. */
export interface WaNumber {
  id: string;
  label: string;
  /** meta = API oficial do WhatsApp; evolution = QR Code (servidor próprio) */
  provider?: 'meta' | 'evolution';
  /** API oficial: "Identificação do número de telefone" no painel da Meta */
  phoneNumberId?: string;
  /** nome da instância na Evolution API */
  instance: string;
  phone: string;
  status: WaStatus;
  /** QR Code (imagem base64) enquanto aguarda leitura */
  qr: string | null;
  /** onde os leads novos deste número entram */
  pipelineId: string;
  stageId: string;
  /** responsável padrão dos leads novos (null = sem dono, todos veem) */
  defaultOwnerId: string | null;
  /** pedido do CRM para a ponte: conectar (gerar QR) ou desconectar */
  command: 'conectar' | 'desconectar' | null;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  numberId: string;
  /** telefone do cliente (55 + DDD + número) */
  phone: string;
  name: string;
  contactId: string | null;
  dealId: string | null;
  /** atendente responsável (null = sem dono) */
  ownerId: string | null;
  lastMessageAt: string;
  lastMessageText: string;
  lastFrom: 'cliente' | 'empresa';
  unread: number;
  /** número exatamente como o WhatsApp informou (usado para responder) */
  waTo?: string;
}

export type MessageType = 'texto' | 'imagem' | 'audio' | 'video' | 'documento' | 'figurinha' | 'localizacao' | 'contato' | 'outro';

export interface Message {
  id: string;
  conversationId: string;
  direction: 'in' | 'out';
  type: MessageType;
  text: string;
  fileName?: string;
  at: string;
  status: 'pendente' | 'enviada' | 'entregue' | 'lida' | 'recebida' | 'erro';
  error?: string;
  /** quem enviou pelo CRM (null = enviada pelo celular) */
  authorId: string | null;
  /** id da mensagem no WhatsApp */
  waId?: string;
}

export interface Settings {
  lossReasons: string[];
  origins: string[];
  /** respostas rápidas do WhatsApp */
  quickReplies?: string[];
}

export interface DB {
  version: 1;
  users: User[];
  pipelines: Pipeline[];
  stages: Stage[];
  contacts: Contact[];
  deals: Deal[];
  notes: Note[];
  tasks: Task[];
  events: StageEvent[];
  waNumbers: WaNumber[];
  conversations: Conversation[];
  /** só no modo local; na nuvem as mensagens são lidas por conversa */
  messages: Message[];
  settings: Settings;
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
  organico: 'Orgânico',
  indicacao: 'Indicação',
  outro: 'Outro',
};
