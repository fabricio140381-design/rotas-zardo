-- Zardo CRM — esquema para o banco na nuvem (Supabase / PostgreSQL).
-- Etapa 2: hoje o app grava no navegador; este arquivo prepara a migração
-- para que a equipe inteira compartilhe os mesmos dados.
-- Espelha os tipos de src/types.ts.

create table usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  email text not null unique,
  papel text not null check (papel in ('gestor', 'vendedor')),
  ativo boolean not null default true
);

create table funis (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  ordem int not null default 0
);

create table etapas (
  id uuid primary key default gen_random_uuid(),
  funil_id uuid not null references funis (id) on delete cascade,
  nome text not null,
  ordem int not null default 0,
  tipo text not null check (tipo in ('aberta', 'ganho', 'perdido'))
);

create table contatos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text not null default '',
  email text not null default '',
  empresa text not null default '',
  cidade text not null default '',
  observacoes text not null default '',
  criado_em timestamptz not null default now()
);

create table negocios (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  contato_id uuid references contatos (id) on delete set null,
  funil_id uuid not null references funis (id),
  etapa_id uuid not null references etapas (id),
  valor numeric(14, 2) not null default 0,
  responsavel_id uuid references usuarios (id) on delete set null,
  situacao text not null check (situacao in ('aberto', 'ganho', 'perdido')),
  tags text[] not null default '{}',
  origem text not null default '',
  canal text not null default 'organico',
  utm_source text not null default '',
  utm_medium text not null default '',
  utm_campaign text not null default '',
  utm_content text not null default '',
  utm_term text not null default '',
  motivo_perda text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  etapa_desde timestamptz not null default now(),
  fechado_em timestamptz
);

create table notas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references negocios (id) on delete cascade,
  autor_id uuid not null references usuarios (id),
  texto text not null,
  criado_em timestamptz not null default now()
);

create table tarefas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid references negocios (id) on delete cascade,
  responsavel_id uuid not null references usuarios (id),
  titulo text not null,
  vence_em timestamptz not null,
  concluida_em timestamptz,
  criado_em timestamptz not null default now()
);

-- Jornada: cada entrada de um negócio numa etapa
create table jornada (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references negocios (id) on delete cascade,
  de_etapa_id uuid references etapas (id) on delete set null,
  para_etapa_id uuid not null references etapas (id) on delete cascade,
  por_usuario_id uuid not null references usuarios (id),
  em timestamptz not null default now()
);

create index on negocios (funil_id, etapa_id);
create index on negocios (responsavel_id);
create index on tarefas (responsavel_id, vence_em) where concluida_em is null;
create index on jornada (negocio_id, em);

-- Permissões: gestor vê tudo; vendedor vê os próprios negócios e os sem dono.
create or replace function eh_gestor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuarios where id = auth.uid() and papel = 'gestor' and ativo);
$$;

alter table usuarios enable row level security;
alter table funis enable row level security;
alter table etapas enable row level security;
alter table contatos enable row level security;
alter table negocios enable row level security;
alter table notas enable row level security;
alter table tarefas enable row level security;
alter table jornada enable row level security;

create policy "equipe lê usuários" on usuarios for select to authenticated using (true);
create policy "gestor edita usuários" on usuarios for all to authenticated using (eh_gestor()) with check (eh_gestor());

create policy "equipe lê funis" on funis for select to authenticated using (true);
create policy "gestor edita funis" on funis for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy "equipe lê etapas" on etapas for select to authenticated using (true);
create policy "gestor edita etapas" on etapas for all to authenticated using (eh_gestor()) with check (eh_gestor());

create policy "equipe usa contatos" on contatos for all to authenticated using (true) with check (true);

create policy "ver negócios" on negocios for select to authenticated
  using (eh_gestor() or responsavel_id = auth.uid() or responsavel_id is null);
create policy "editar negócios" on negocios for all to authenticated
  using (eh_gestor() or responsavel_id = auth.uid() or responsavel_id is null)
  with check (eh_gestor() or responsavel_id = auth.uid() or responsavel_id is null);

create policy "notas do negócio" on notas for all to authenticated
  using (exists (select 1 from negocios n where n.id = negocio_id))
  with check (autor_id = auth.uid());
create policy "jornada do negócio" on jornada for all to authenticated
  using (exists (select 1 from negocios n where n.id = negocio_id))
  with check (por_usuario_id = auth.uid());
create policy "tarefas" on tarefas for all to authenticated
  using (eh_gestor() or responsavel_id = auth.uid())
  with check (eh_gestor() or responsavel_id = auth.uid());
