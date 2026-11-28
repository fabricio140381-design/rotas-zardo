import { useState } from 'react';
import { CheckCircle2, Circle, MessageCircle, RotateCcw, Trash2, Trophy, XCircle } from 'lucide-react';
import {
  addNote,
  addTask,
  createDeal,
  currentUser,
  deleteDeal,
  deleteNote,
  deleteTask,
  moveDeal,
  saveContact,
  stageById,
  stagesOf,
  toggleTask,
  updateDeal,
  useDb,
} from '../store';
import { useNav } from '../nav';
import { CHANNELS, CHANNEL_LABEL, type Channel, type Deal } from '../types';
import { daysBetween, fmtDate, fmtDateTime, fromLocalInput, money, toLocalInput, whatsappLink } from '../utils';
import { Avatar, confirmDialog, Modal, TagInput, toast } from './ui';
import { LossReasonModal } from './LossReasonModal';

const TAG_SUGGESTIONS = ['Quente', 'Morno', 'Frio', 'Arquiteto', 'Obra nova', 'Reforma', 'Aguardando retorno'];

export function DealModal({ dealId, onClose }: { dealId: string; onClose: () => void }) {
  const db = useDb();
  const user = currentUser(db)!;
  const nav = useNav();
  const deal = db.deals.find((d) => d.id === dealId);
  const [lossTo, setLossTo] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState(() => {
    const d = new Date(Date.now() + 86_400_000);
    d.setHours(9, 0, 0, 0);
    return toLocalInput(d.toISOString());
  });
  const [showUtm, setShowUtm] = useState(false);

  if (!deal) return null;
  const stage = stageById(db, deal.stageId);
  const stages = stagesOf(db, deal.pipelineId);
  const contact = db.contacts.find((c) => c.id === deal.contactId);
  const notes = db.notes.filter((n) => n.dealId === deal.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tasks = db.tasks.filter((t) => t.dealId === deal.id).sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || a.dueAt.localeCompare(b.dueAt));
  const events = db.events.filter((e) => e.dealId === deal.id).sort((a, b) => a.at.localeCompare(b.at));
  const userName = (id: string | null) => (id === 'whatsapp' ? 'WhatsApp (automático)' : db.users.find((u) => u.id === id)?.name ?? '—');
  const canEdit = user.role === 'gestor' || deal.ownerId === user.id || deal.ownerId === null;

  const set = (patch: Partial<Deal>) => canEdit && updateDeal(deal.id, patch);
  const goStage = (stageId: string) => {
    const target = stageById(db, stageId);
    if (!target) return;
    if (target.kind === 'perdido') return setLossTo(stageId);
    moveDeal(deal.id, stageId, user.id);
    if (target.kind === 'ganho') toast(`🎉 Venda registrada: ${money(deal.value)}`);
  };
  const won = stages.find((s) => s.kind === 'ganho');
  const lost = stages.find((s) => s.kind === 'perdido');
  const firstOpen = stages.find((s) => s.kind === 'aberta');

  return (
    <Modal
      wide
      title={
        <span className="row" style={{ gap: 10 }}>
          {deal.title}
          {deal.status === 'ganho' && <span className="chip ok">Ganho</span>}
          {deal.status === 'perdido' && <span className="chip bad">Perdido</span>}
          {deal.status === 'aberto' && <span className="chip blue">{stage?.name}</span>}
        </span>
      }
      onClose={onClose}
      actions={
        canEdit && (
          <div className="row">
            {deal.status === 'aberto' ? (
              <>
                {won && (
                  <button className="btn ok small" onClick={() => goStage(won.id)}>
                    <Trophy size={14} /> Ganho
                  </button>
                )}
                {lost && (
                  <button className="btn bad small" onClick={() => goStage(lost.id)}>
                    <XCircle size={14} /> Perdido
                  </button>
                )}
              </>
            ) : (
              firstOpen && (
                <button className="btn small" onClick={() => goStage(firstOpen.id)}>
                  <RotateCcw size={14} /> Reabrir
                </button>
              )
            )}
            <button
              className="icon-btn"
              title="Excluir negócio"
              aria-label="Excluir negócio"
              onClick={async () => {
                if (await confirmDialog('Excluir este negócio com notas, tarefas e jornada?', 'Excluir')) {
                  deleteDeal(deal.id);
                  onClose();
                }
              }}
            >
              <Trash2 size={17} />
            </button>
          </div>
        )
      }
    >
      {!canEdit && <p className="alert warn" style={{ marginTop: 0 }}>Somente leitura: este negócio é de outro vendedor.</p>}
      <div className="deal-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="grid2">
            <label className="field">
              Título
              <input className="input" defaultValue={deal.title} disabled={!canEdit} onBlur={(e) => e.target.value.trim() && set({ title: e.target.value.trim() })} />
            </label>
            <label className="field">
              Valor (R$)
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                defaultValue={deal.value || ''}
                disabled={!canEdit}
                onBlur={(e) => set({ value: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="field">
              Funil
              <select
                className="input"
                value={deal.pipelineId}
                disabled={!canEdit}
                onChange={(e) => {
                  const target = stagesOf(db, e.target.value).find((s) => s.kind === 'aberta');
                  if (target) moveDeal(deal.id, target.id, user.id);
                }}
              >
                {db.pipelines.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Etapa
              <select className="input" value={deal.stageId} disabled={!canEdit} onChange={(e) => goStage(e.target.value)}>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Contato
              <select className="input" value={deal.contactId ?? ''} disabled={!canEdit} onChange={(e) => set({ contactId: e.target.value || null })}>
                <option value="">— sem contato —</option>
                {[...db.contacts]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Responsável
              <select
                className="input"
                value={deal.ownerId ?? ''}
                disabled={user.role !== 'gestor' && deal.ownerId !== null}
                onChange={(e) => set({ ownerId: e.target.value || null })}
              >
                <option value="">— sem responsável —</option>
                {db.users
                  .filter((u) => u.active || u.id === deal.ownerId)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {db.conversations
            .filter((c) => c.dealId === deal.id)
            .map((c) => (
              <button key={c.id} className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => nav.openConversation(c.id)}>
                <MessageCircle size={15} color="var(--ok)" />
                <span className="ellipsis">
                  Conversa no WhatsApp ({db.waNumbers.find((n) => n.id === c.numberId)?.label}) · {c.lastMessageText}
                </span>
                {c.unread > 0 && <span className="unread" style={{ marginLeft: 'auto' }}>{c.unread}</span>}
              </button>
            ))}
          {contact && (
            <div className="card card-pad row" style={{ background: 'var(--panel-2)', boxShadow: 'none' }}>
              <Avatar name={contact.name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <button className="btn ghost" style={{ padding: 0, fontWeight: 600 }} onClick={() => nav.openContact(contact.id)}>
                  {contact.name}
                </button>
                <div className="muted small">{[contact.phone, contact.email, contact.city].filter(Boolean).join(' · ')}</div>
              </div>
              {contact.phone && (
                <a className="btn small" href={whatsappLink(contact.phone)} target="_blank" rel="noreferrer">
                  <MessageCircle size={14} /> WhatsApp
                </a>
              )}
            </div>
          )}

          <label className="field">
            Etiquetas
            <TagInput value={deal.tags} onChange={(tags) => set({ tags })} suggestions={TAG_SUGGESTIONS} />
          </label>

          <div className="grid2">
            <label className="field">
              Origem
              <input className="input" list="origins" defaultValue={deal.origin} disabled={!canEdit} onBlur={(e) => set({ origin: e.target.value })} />
              <datalist id="origins">
                {db.settings.origins.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </label>
            <label className="field">
              Canal
              <select className="input" value={deal.channel} disabled={!canEdit} onChange={(e) => set({ channel: e.target.value as Channel })}>
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {CHANNEL_LABEL[c]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <button className="btn ghost small" style={{ paddingLeft: 0 }} onClick={() => setShowUtm(!showUtm)}>
              {showUtm ? '▾' : '▸'} Rastreio de campanha (UTM){deal.utm.campaign ? `: ${deal.utm.campaign}` : ''}
            </button>
            {showUtm && (
              <div className="grid3" style={{ marginTop: 6 }}>
                {(['source', 'medium', 'campaign', 'content', 'term'] as const).map((k) => (
                  <label className="field" key={k}>
                    {{ source: 'Fonte', medium: 'Meio', campaign: 'Campanha', content: 'Conteúdo', term: 'Termo' }[k]}
                    <input className="input" defaultValue={deal.utm[k]} disabled={!canEdit} onBlur={(e) => set({ utm: { ...deal.utm, [k]: e.target.value } })} />
                  </label>
                ))}
              </div>
            )}
          </div>
          {deal.status === 'perdido' && (
            <label className="field">
              Motivo da perda
              <input className="input" defaultValue={deal.lossReason} disabled={!canEdit} onBlur={(e) => set({ lossReason: e.target.value })} />
            </label>
          )}

          <div>
            <h3 className="section-title">Notas</h3>
            <form
              className="row"
              style={{ alignItems: 'flex-start' }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!noteText.trim()) return;
                addNote(deal.id, user.id, noteText.trim());
                setNoteText('');
              }}
            >
              <textarea className="input" style={{ minHeight: 44 }} placeholder="Escreva uma nota…" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
              <button className="btn primary" type="submit" disabled={!noteText.trim()}>
                Salvar
              </button>
            </form>
            {notes.map((n) => (
              <div key={n.id} className="list-item">
                <Avatar name={userName(n.authorId)} />
                <div style={{ flex: 1 }}>
                  <div className="small muted">
                    {userName(n.authorId)} · {fmtDateTime(n.createdAt)}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{n.text}</div>
                </div>
                {(n.authorId === user.id || user.role === 'gestor') && (
                  <button className="icon-btn" aria-label="Excluir nota" onClick={() => deleteNote(n.id)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card card-pad" style={{ boxShadow: 'none' }}>
            <div className="grid2 small">
              <div>
                <div className="muted">Criado em</div>
                <b>{fmtDate(deal.createdAt)}</b>
              </div>
              <div>
                <div className="muted">Na etapa atual há</div>
                <b>{daysBetween(deal.stageChangedAt)} dia(s)</b>
              </div>
              {deal.closedAt && (
                <div>
                  <div className="muted">Fechado em</div>
                  <b>{fmtDate(deal.closedAt)}</b>
                </div>
              )}
              {deal.closedAt && (
                <div>
                  <div className="muted">Ciclo total</div>
                  <b>{daysBetween(deal.createdAt, deal.closedAt)} dia(s)</b>
                </div>
              )}
            </div>
          </div>

          <div>
            <h3 className="section-title">Tarefas</h3>
            {tasks.map((t) => {
              const late = !t.doneAt && new Date(t.dueAt).getTime() < Date.now();
              return (
                <div key={t.id} className="list-item" style={{ alignItems: 'center' }}>
                  <button className="icon-btn" onClick={() => toggleTask(t.id)} aria-label={t.doneAt ? 'Reabrir tarefa' : 'Concluir tarefa'}>
                    {t.doneAt ? <CheckCircle2 size={18} color="var(--ok)" /> : <Circle size={18} />}
                  </button>
                  <div style={{ flex: 1, textDecoration: t.doneAt ? 'line-through' : undefined, color: t.doneAt ? 'var(--muted)' : undefined }}>
                    {t.title}
                    <div className={`small ${late ? '' : 'muted'}`} style={late ? { color: 'var(--bad)' } : undefined}>
                      {fmtDateTime(t.dueAt)} · {userName(t.ownerId)}
                    </div>
                  </div>
                  <button className="icon-btn" aria-label="Excluir tarefa" onClick={() => deleteTask(t.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
            <form
              style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!taskTitle.trim()) return;
                addTask({ dealId: deal.id, ownerId: deal.ownerId ?? user.id, title: taskTitle.trim(), dueAt: fromLocalInput(taskDue) });
                setTaskTitle('');
              }}
            >
              <input className="input" placeholder="Nova tarefa (ex.: ligar para o cliente)" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
              <div className="row">
                <input className="input" type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
                <button className="btn" type="submit" disabled={!taskTitle.trim()}>
                  Agendar
                </button>
              </div>
            </form>
          </div>

          <div>
            <h3 className="section-title">Jornada</h3>
            <ol className="timeline">
              {events.map((e, i) => {
                const st = stageById(db, e.toStageId);
                const next = events[i + 1];
                const days = daysBetween(e.at, next ? next.at : new Date());
                return (
                  <li key={e.id} className={st?.kind}>
                    <b>{i === 0 ? 'Criado em ' : '→ '}{st?.name ?? 'etapa removida'}</b>
                    <span className="chip" style={{ marginLeft: 6 }}>{days}d</span>
                    <div className="small muted">
                      {fmtDateTime(e.at)} · {userName(e.byUserId)}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
      {lossTo && (
        <LossReasonModal
          onCancel={() => setLossTo(null)}
          onConfirm={(reason) => {
            moveDeal(deal.id, lossTo, user.id, reason);
            setLossTo(null);
          }}
        />
      )}
    </Modal>
  );
}

export function NewDealModal(props: { pipelineId?: string; stageId?: string; contactId?: string; onClose: () => void; onCreated: (id: string) => void }) {
  const db = useDb();
  const user = currentUser(db)!;
  const pipelines = [...db.pipelines].sort((a, b) => a.order - b.order);
  const [pipelineId, setPipelineId] = useState(props.pipelineId ?? pipelines[0]?.id ?? '');
  const openStages = stagesOf(db, pipelineId).filter((s) => s.kind === 'aberta');
  const [stageId, setStageId] = useState(props.stageId ?? '');
  const [contactMode, setContactMode] = useState<'novo' | 'existente'>(props.contactId ? 'existente' : 'novo');
  const [contactId, setContactId] = useState(props.contactId ?? '');
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [ownerId, setOwnerId] = useState(user.id);
  const [origin, setOrigin] = useState('WhatsApp');
  const [channel, setChannel] = useState<Channel>('organico');

  const effectiveStage = openStages.some((s) => s.id === stageId) ? stageId : openStages[0]?.id ?? '';
  const contactLabel = contactMode === 'novo' ? cName.trim() : db.contacts.find((c) => c.id === contactId)?.name ?? '';
  const finalTitle = title.trim() || contactLabel;
  const valid = Boolean(finalTitle && pipelineId && effectiveStage);

  const submit = () => {
    let cid: string | null = contactMode === 'existente' ? contactId || null : null;
    if (contactMode === 'novo' && cName.trim()) cid = saveContact({ name: cName.trim(), phone: cPhone.trim() }).id;
    const deal = createDeal(
      { title: finalTitle, pipelineId, stageId: effectiveStage, contactId: cid, value: Number(value) || 0, ownerId: ownerId || null, origin, channel },
      user.id,
    );
    toast('Negócio criado');
    props.onCreated(deal.id);
  };

  return (
    <Modal
      title="Novo negócio"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!valid} onClick={submit}>
            Criar negócio
          </button>
        </>
      }
    >
      <form
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) submit();
        }}
      >
        <div className="tabs">
          <button type="button" className={`tab ${contactMode === 'novo' ? 'active' : ''}`} onClick={() => setContactMode('novo')}>
            Contato novo
          </button>
          <button type="button" className={`tab ${contactMode === 'existente' ? 'active' : ''}`} onClick={() => setContactMode('existente')}>
            Contato existente
          </button>
        </div>
        {contactMode === 'novo' ? (
          <div className="grid2">
            <label className="field">
              Nome do cliente
              <input className="input" autoFocus value={cName} onChange={(e) => setCName(e.target.value)} />
            </label>
            <label className="field">
              Telefone / WhatsApp
              <input className="input" value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="(51) 99999-9999" />
            </label>
          </div>
        ) : (
          <label className="field">
            Contato
            <select className="input" value={contactId} onChange={(e) => setContactId(e.target.value)}>
              <option value="">— escolha —</option>
              {[...db.contacts]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="field">
          Título do negócio
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={contactLabel || 'Ex.: Janelas da casa nova'} />
        </label>
        <div className="grid2">
          <label className="field">
            Valor estimado (R$)
            <input className="input" type="number" min={0} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          <label className="field">
            Responsável
            <select className="input" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} disabled={user.role !== 'gestor'}>
              <option value="">— sem responsável —</option>
              {db.users
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            Funil
            <select className="input" value={pipelineId} onChange={(e) => setPipelineId(e.target.value)}>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Etapa
            <select className="input" value={effectiveStage} onChange={(e) => setStageId(e.target.value)}>
              {openStages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Origem
            <select className="input" value={origin} onChange={(e) => setOrigin(e.target.value)}>
              {db.settings.origins.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Canal
            <select className="input" value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
