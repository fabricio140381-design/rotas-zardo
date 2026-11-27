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

export interface Settings {
  lossReasons: string[];
  origins: string[];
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
  settings: Settings;
}

export const CHANNEL_LABEL: Record<Channel, string> = {
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
  organico: 'Orgânico',
  indicacao: 'Indicação',
  outro: 'Outro',
};
