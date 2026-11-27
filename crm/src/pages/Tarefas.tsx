import { useState } from 'react';
import { CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { addTask, canSeeDeal, currentUser, deleteTask, toggleTask, useDb } from '../store';
import { useNav } from '../nav';
import { fmtDateTime, fromLocalInput, startOfDay, toLocalInput } from '../utils';
import { Modal } from '../components/ui';

type Filter = 'atrasadas' | 'hoje' | 'proximas' | 'concluidas';

export function TarefasPage() {
  const db = useDb();
  const user = currentUser(db)!;
  const nav = useNav();
  const [filter, setFilter] = useState<Filter>('hoje');
  const [who, setWho] = useState<string>(user.id);
  const [creating, setCreating] = useState(false);

  const today = startOfDay(new Date()).getTime();
  const tomorrow = today + 86_400_000;
  const now = Date.now();
  const mine = db.tasks.filter((t) => (who === 'todos' ? user.role === 'gestor' : t.ownerId === who));
  const groups: Record<Filter, typeof mine> = {
    atrasadas: mine.filter((t) => !t.doneAt && new Date(t.dueAt).getTime() < today),
    hoje: mine.filter((t) => !t.doneAt && new Date(t.dueAt).getTime() >= today && new Date(t.dueAt).getTime() < tomorrow),
    proximas: mine.filter((t) => !t.doneAt && new Date(t.dueAt).getTime() >= tomorrow),
    concluidas: mine.filter((t) => t.doneAt).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')),
  };
  const list = filter === 'concluidas' ? groups.concluidas.slice(0, 100) : [...groups[filter]].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const userName = (id: string) => db.users.find((u) => u.id === id)?.name ?? '—';

  const labels: Record<Filter, string> = { atrasadas: 'Atrasadas', hoje: 'Hoje', proximas: 'Próximas', concluidas: 'Concluídas' };

  return (
    <>
      <div className="page-head">
        <h1>Tarefas</h1>
        {user.role === 'gestor' && (
          <select className="input" style={{ width: 'auto' }} value={who} onChange={(e) => setWho(e.target.value)} aria-label="De quem">
            <option value={user.id}>Minhas tarefas</option>
            <option value="todos">Toda a equipe</option>
            {db.users
              .filter((u) => u.id !== user.id && u.active)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </select>
        )}
        <button className="btn primary" onClick={() => setCreating(true)}>
          <Plus size={16} /> Nova tarefa
        </button>
      </div>
      <div className="tabs" style={{ marginBottom: 14 }}>
        {(Object.keys(labels) as Filter[]).map((k) => (
          <button key={k} className={`tab ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>
            {labels[k]}
            {k !== 'concluidas' && (
              <span className={`chip ${k === 'atrasadas' && groups[k].length ? 'bad' : ''}`}>{groups[k].length}</span>
            )}
          </button>
        ))}
      </div>
      <div className="card card-pad">
        {list.length === 0 && <div className="empty">Nada por aqui. 👌</div>}
        {list.map((t) => {
          const deal = t.dealId ? db.deals.find((d) => d.id === t.dealId) : undefined;
          const late = !t.doneAt && new Date(t.dueAt).getTime() < now;
          return (
            <div key={t.id} className="list-item" style={{ alignItems: 'center' }}>
              <button className="icon-btn" onClick={() => toggleTask(t.id)} aria-label={t.doneAt ? 'Reabrir tarefa' : 'Concluir tarefa'}>
                {t.doneAt ? <CheckCircle2 size={20} color="var(--ok)" /> : <Circle size={20} />}
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, textDecoration: t.doneAt ? 'line-through' : undefined }}>{t.title}</div>
                <div className="small muted">
                  <span style={late ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>{fmtDateTime(t.dueAt)}</span>
                  {who === 'todos' && ` · ${userName(t.ownerId)}`}
                  {deal && (
                    <>
                      {' · '}
                      {canSeeDeal(user, deal) ? (
                        <button className="btn ghost small" style={{ padding: 0, color: 'var(--brand-2)' }} onClick={() => nav.openDeal(deal.id)}>
                          {deal.title}
                        </button>
                      ) : (
                        deal.title
                      )}
                    </>
                  )}
                </div>
              </div>
              <button className="icon-btn" aria-label="Excluir tarefa" onClick={() => deleteTask(t.id)}>
                <Trash2 size={15} />
              </button>
            </div>
          );
        })}
      </div>
      {creating && <NewTaskModal onClose={() => setCreating(false)} />}
    </>
  );
}

function NewTaskModal({ onClose }: { onClose: () => void }) {
  const db = useDb();
  const user = currentUser(db)!;
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    return toLocalInput(d.toISOString());
  });
  const [dealId, setDealId] = useState('');
  const [ownerId, setOwnerId] = useState(user.id);
  const deals = db.deals.filter((d) => d.status === 'aberto' && canSeeDeal(user, d)).sort((a, b) => a.title.localeCompare(b.title));
  const save = () => {
    if (!title.trim()) return;
    addTask({ title: title.trim(), dueAt: fromLocalInput(due), dealId: dealId || null, ownerId });
    onClose();
  };
  return (
    <Modal
      title="Nova tarefa"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!title.trim()} onClick={save}>
            Agendar
          </button>
        </>
      }
    >
      <form
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          O que fazer
          <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Ligar para confirmar a medição" />
        </label>
        <div className="grid2">
          <label className="field">
            Quando
            <input className="input" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="field">
            Responsável
            <select className="input" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} disabled={user.role !== 'gestor'}>
              {db.users
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <label className="field">
          Negócio (opcional)
          <select className="input" value={dealId} onChange={(e) => setDealId(e.target.value)}>
            <option value="">— nenhum —</option>
            {deals.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
