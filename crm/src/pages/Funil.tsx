import { useMemo, useState } from 'react';
import { CalendarClock, Clock, Plus, Search } from 'lucide-react';
import { currentUser, moveDeal, stagesOf, useDb, visibleDeals } from '../store';
import { useNav } from '../nav';
import { Avatar, toast } from '../components/ui';
import { LossReasonModal } from '../components/LossReasonModal';
import { daysBetween, money, moneyShort, normalize } from '../utils';
import type { Deal, Stage } from '../types';

const PIPE_KEY = 'zardo-crm:funil';

export function FunilPage() {
  const db = useDb();
  const user = currentUser(db)!;
  const nav = useNav();
  const pipelines = [...db.pipelines].sort((a, b) => a.order - b.order);
  const [pipelineId, setPipelineId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PIPE_KEY);
      if (saved && pipelines.some((p) => p.id === saved)) return saved;
    } catch {
      /* ok */
    }
    return pipelines[0]?.id ?? '';
  });
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState<string>('todos');
  const [stale, setStale] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [pendingLoss, setPendingLoss] = useState<{ dealId: string; stageId: string } | null>(null);

  const pid = pipelines.some((p) => p.id === pipelineId) ? pipelineId : pipelines[0]?.id ?? '';
  const stages = stagesOf(db, pid);

  const contactName = useMemo(() => new Map(db.contacts.map((c) => [c.id, c.name])), [db.contacts]);
  const userName = useMemo(() => new Map(db.users.map((u) => [u.id, u.name])), [db.users]);
  const openTaskByDeal = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of db.tasks) if (!t.doneAt && t.dealId) m.set(t.dealId, Math.min(m.get(t.dealId) ?? Infinity, new Date(t.dueAt).getTime()));
    return m;
  }, [db.tasks]);

  const deals = visibleDeals(db, user).filter((d) => {
    if (d.pipelineId !== pid) return false;
    if (owner === 'eu' && d.ownerId !== user.id) return false;
    if (owner === 'sem' && d.ownerId !== null) return false;
    if (owner !== 'todos' && owner !== 'eu' && owner !== 'sem' && d.ownerId !== owner) return false;
    if (stale && (d.status !== 'aberto' || daysBetween(d.stageChangedAt) < 7)) return false;
    if (q) {
      const hay = normalize(`${d.title} ${contactName.get(d.contactId ?? '') ?? ''} ${d.tags.join(' ')} ${d.origin}`);
      if (!hay.includes(normalize(q))) return false;
    }
    return true;
  });

  const byStage = (s: Stage) => deals.filter((d) => d.stageId === s.id).sort((a, b) => (s.kind === 'aberta' ? a.stageChangedAt.localeCompare(b.stageChangedAt) : b.stageChangedAt.localeCompare(a.stageChangedAt)));
  const openTotal = deals.filter((d) => d.status === 'aberto').reduce((s, d) => s + d.value, 0);

  const drop = (stage: Stage) => {
    const id = dragId;
    setDragId(null);
    setOverStage(null);
    if (!id) return;
    const deal = db.deals.find((d) => d.id === id);
    if (!deal || deal.stageId === stage.id) return;
    if (stage.kind === 'perdido') {
      setPendingLoss({ dealId: id, stageId: stage.id });
      return;
    }
    moveDeal(id, stage.id, user.id);
    if (stage.kind === 'ganho') toast(`🎉 Venda registrada: ${money(deal.value)}`);
  };

  const choosePipeline = (id: string) => {
    setPipelineId(id);
    try {
      localStorage.setItem(PIPE_KEY, id);
    } catch {
      /* ok */
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Funil</h1>
        <div className="tabs" role="tablist">
          {pipelines.map((p) => (
            <button key={p.id} className={`tab ${p.id === pid ? 'active' : ''}`} onClick={() => choosePipeline(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        <button className="btn primary" onClick={() => nav.newDeal({ pipelineId: pid })}>
          <Plus size={16} /> Novo negócio
        </button>
      </div>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <div className="row" style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, color: 'var(--muted)' }} />
          <input className="input" style={{ paddingLeft: 32 }} placeholder="Buscar negócio, contato ou etiqueta" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" style={{ width: 'auto' }} value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Responsável">
          <option value="todos">{user.role === 'gestor' ? 'Toda a equipe' : 'Meus e sem dono'}</option>
          <option value="eu">Só os meus</option>
          <option value="sem">Sem responsável</option>
          {user.role === 'gestor' &&
            db.users
              .filter((u) => u.active)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
        </select>
        <label className="row small" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={stale} onChange={(e) => setStale(e.target.checked)} /> Parados há 7+ dias
        </label>
        <span className="spacer" />
        <span className="muted small">
          {deals.filter((d) => d.status === 'aberto').length} abertos · <b style={{ color: 'var(--text)' }}>{money(openTotal)}</b> em negociação
        </span>
      </div>

      <div className="board">
        {stages.map((s) => {
          const list = byStage(s);
          const sum = list.reduce((acc, d) => acc + d.value, 0);
          return (
            <section
              key={s.id}
              className={`col ${overStage === s.id ? 'drop' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (overStage !== s.id) setOverStage(s.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverStage(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(s);
              }}
              aria-label={`Etapa ${s.name}`}
            >
              <div className={`col-head ${s.kind}`}>
                <div className="name">
                  {s.name}
                  <span className="chip">{list.length}</span>
                </div>
                <div className="sum">{moneyShort(sum)}</div>
              </div>
              <div className="col-body">
                {list.length === 0 && <div className="col-empty">Arraste negócios para cá</div>}
                {list.map((d) => (
                  <DealCard
                    key={d.id}
                    deal={d}
                    contact={contactName.get(d.contactId ?? '')}
                    owner={userName.get(d.ownerId ?? '')}
                    nextTask={openTaskByDeal.get(d.id)}
                    dragging={dragId === d.id}
                    onDragStart={() => setDragId(d.id)}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverStage(null);
                    }}
                    onOpen={() => nav.openDeal(d.id)}
                  />
                ))}
                {s.kind === 'aberta' && (
                  <button className="btn ghost small" style={{ justifyContent: 'center', color: 'var(--muted)' }} onClick={() => nav.newDeal({ pipelineId: pid, stageId: s.id })}>
                    <Plus size={14} /> Adicionar
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {pendingLoss && (
        <LossReasonModal
          onCancel={() => setPendingLoss(null)}
          onConfirm={(reason) => {
            moveDeal(pendingLoss.dealId, pendingLoss.stageId, user.id, reason);
            setPendingLoss(null);
          }}
        />
      )}
    </>
  );
}

function DealCard(props: {
  deal: Deal;
  contact?: string;
  owner?: string;
  nextTask?: number;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onOpen: () => void;
}) {
  const { deal: d } = props;
  const days = daysBetween(d.stageChangedAt);
  const now = Date.now();
  const overdue = props.nextTask !== undefined && props.nextTask < now;
  return (
    <article
      className={`deal-card ${props.dragging ? 'dragging' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', d.id);
        props.onDragStart();
      }}
      onDragEnd={props.onDragEnd}
      onClick={props.onOpen}
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && props.onOpen()}
    >
      <div className="t">{d.title}</div>
      {props.contact && props.contact !== d.title && <div className="muted small" style={{ marginTop: 2 }}>{props.contact}</div>}
      <div className="v">{money(d.value)}</div>
      <div className="meta">
        {d.tags.slice(0, 2).map((t) => (
          <span key={t} className={`chip ${t.toLowerCase() === 'quente' ? 'bad' : 'blue'}`}>
            {t}
          </span>
        ))}
        {d.status === 'perdido' && d.lossReason && <span className="chip bad">{d.lossReason}</span>}
        {d.status === 'aberto' && days >= 7 && (
          <span className="chip warn" title="Dias sem mudar de etapa">
            <Clock size={11} /> {days}d parado
          </span>
        )}
        {props.nextTask !== undefined && (
          <span className={`chip ${overdue ? 'bad' : ''}`} title="Próxima tarefa">
            <CalendarClock size={11} /> {overdue ? 'atrasada' : new Date(props.nextTask).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
          </span>
        )}
        <span className="spacer" />
        {props.owner && <Avatar name={props.owner} />}
      </div>
    </article>
  );
}
