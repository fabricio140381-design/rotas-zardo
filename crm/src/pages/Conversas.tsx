import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, CheckCheck, Clock, ExternalLink, MessageCircle, Plus, Search, Send, Zap } from 'lucide-react';
import {
  assignConversation,
  canSeeConversation,
  createDealFromConversation,
  currentUser,
  getDb,
  markConversationRead,
  MODE,
  sendMessage,
  simulateInbound,
  stageById,
  useDb,
  useMessages,
} from '../store';
import { useNav } from '../nav';
import { Avatar, Modal, toast } from '../components/ui';
import { formatPhone, normalize, phoneKey } from '../utils';
import type { Conversation, Message } from '../types';

type Filter = 'sem_resposta' | 'aguardando' | 'todas';

function shortTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === y.toDateString()) return 'ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function waitingFor(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

export function ConversasPage() {
  const db = useDb();
  const user = currentUser(db)!;
  const nav = useNav();
  const [filter, setFilter] = useState<Filter>('todas');
  const [numberId, setNumberId] = useState('todos');
  const [q, setQ] = useState('');
  const [simulating, setSimulating] = useState(false);
  const selectedId = nav.conversationId;

  const numberLabel = useMemo(() => new Map(db.waNumbers.map((n) => [n.id, n.label])), [db.waNumbers]);
  const userName = useMemo(() => new Map(db.users.map((u) => [u.id, u.name])), [db.users]);
  const visible = db.conversations.filter((c) => canSeeConversation(user, c));
  const counts = {
    sem_resposta: visible.filter((c) => c.lastFrom === 'cliente').length,
    aguardando: visible.filter((c) => c.lastFrom === 'empresa').length,
    todas: visible.length,
  };
  const list = visible
    .filter((c) => (filter === 'sem_resposta' ? c.lastFrom === 'cliente' : filter === 'aguardando' ? c.lastFrom === 'empresa' : true))
    .filter((c) => numberId === 'todos' || c.numberId === numberId)
    .filter((c) => !q || normalize(`${c.name} ${c.phone} ${c.lastMessageText}`).includes(normalize(q)))
    // sem resposta: quem espera há mais tempo primeiro; demais: mais recentes primeiro
    .sort((a, b) => (filter === 'sem_resposta' ? a.lastMessageAt.localeCompare(b.lastMessageAt) : b.lastMessageAt.localeCompare(a.lastMessageAt)));
  const selected = visible.find((c) => c.id === selectedId) ?? null;

  useEffect(() => {
    if (selected && selected.unread > 0) markConversationRead(selected.id);
  }, [selected?.id, selected?.unread]);

  const noNumbers = db.waNumbers.length === 0;

  return (
    <div className="inbox">
      <section className={`inbox-list card ${selected ? 'has-chat' : ''}`}>
        <div className="inbox-list-head">
          <div className="row">
            <h1 style={{ fontSize: 19, flex: 1 }}>Conversas</h1>
            {MODE === 'local' && db.waNumbers.length > 0 && (
              <button className="btn small" onClick={() => setSimulating(true)} title="Demonstração: simula um cliente mandando mensagem">
                <Plus size={14} /> Simular cliente
              </button>
            )}
          </div>
          <div className="tabs" style={{ width: '100%' }}>
            {(
              [
                ['todas', 'Todas'],
                ['sem_resposta', 'Sem resp.'],
                ['aguardando', 'Aguardando'],
              ] as [Filter, string][]
            ).map(([k, label]) => (
              <button key={k} className={`tab ${filter === k ? 'active' : ''}`} style={{ flex: 1, justifyContent: 'center' }} onClick={() => setFilter(k)}>
                {label}
                <span className={`chip ${k === 'sem_resposta' && counts[k] ? 'bad' : ''}`}>{counts[k]}</span>
              </button>
            ))}
          </div>
          <div className="row">
            <div className="row" style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <Search size={15} style={{ position: 'absolute', left: 10, color: 'var(--muted)' }} />
              <input className="input" style={{ paddingLeft: 32 }} placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar conversa" />
            </div>
            {db.waNumbers.length > 1 && (
              <select className="input" style={{ width: 'auto' }} value={numberId} onChange={(e) => setNumberId(e.target.value)} aria-label="Número">
                <option value="todos">Todos os números</option>
                {db.waNumbers.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className="inbox-items">
          {noNumbers && (
            <div className="empty">
              Nenhum número de WhatsApp conectado.
              {user.role === 'gestor' && (
                <div style={{ marginTop: 10 }}>
                  <button className="btn primary" onClick={() => nav.go('config')}>
                    Conectar um número
                  </button>
                </div>
              )}
            </div>
          )}
          {!noNumbers && list.length === 0 && <div className="empty">Nenhuma conversa aqui.</div>}
          {list.map((c) => (
            <button key={c.id} className={`inbox-item ${c.id === selectedId ? 'active' : ''}`} onClick={() => nav.setConversationId(c.id)}>
              <Avatar name={c.name} />
              <span className="inbox-item-body">
                <span className="row" style={{ gap: 6 }}>
                  <b className="ellipsis" style={{ flex: 1 }}>
                    {c.name}
                  </b>
                  <span className={`small ${c.unread ? '' : 'muted'}`} style={c.unread ? { color: 'var(--ok)', fontWeight: 600 } : undefined}>
                    {shortTime(c.lastMessageAt)}
                  </span>
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <span className="ellipsis muted small" style={{ flex: 1 }}>
                    {c.lastFrom === 'empresa' && '✓ '}
                    {c.lastMessageText}
                  </span>
                  {c.unread > 0 && <span className="unread">{c.unread}</span>}
                </span>
                <span className="row" style={{ gap: 6, marginTop: 2 }}>
                  {db.waNumbers.length > 1 && <span className="chip">{numberLabel.get(c.numberId)}</span>}
                  {c.lastFrom === 'cliente' && <span className="chip warn">esperando {waitingFor(c.lastMessageAt)}</span>}
                  <span className="spacer" />
                  <span className="small muted ellipsis">{c.ownerId ? userName.get(c.ownerId) : 'sem atendente'}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className={`inbox-chat card ${selected ? 'has-chat' : ''}`}>
        {selected ? (
          <Chat key={selected.id} conv={selected} onBack={() => nav.setConversationId(null)} />
        ) : (
          <div className="empty" style={{ margin: 'auto' }}>
            <MessageCircle size={40} style={{ opacity: 0.3 }} />
            <div>Escolha uma conversa</div>
          </div>
        )}
      </section>
      {simulating && <SimulateModal onClose={() => setSimulating(false)} />}
    </div>
  );
}

function Chat({ conv, onBack }: { conv: Conversation; onBack: () => void }) {
  const db = useDb();
  const user = currentUser(db)!;
  const nav = useNav();
  const messages = useMessages(conv.id);
  const [text, setText] = useState('');
  const [showQuick, setShowQuick] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const num = db.waNumbers.find((n) => n.id === conv.numberId);
  const deal = conv.dealId ? db.deals.find((d) => d.id === conv.dealId) : undefined;
  const stage = deal && stageById(db, deal.stageId);
  const canWrite = user.role === 'gestor' || conv.ownerId === user.id || conv.ownerId === null;
  const quick = db.settings.quickReplies ?? [];
  // API oficial: mensagem livre só até 24h depois da última mensagem do cliente
  const lastIn = [...messages].reverse().find((m) => m.direction === 'in');
  const outside24h = !!lastIn && Date.now() - new Date(lastIn.at).getTime() > 24 * 3_600_000;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const send = () => {
    if (!text.trim()) return;
    if (conv.ownerId === null) assignConversation(conv.id, user.id);
    sendMessage(conv.id, text, user.id);
    setText('');
  };

  // agrupa por dia
  let lastDay = '';
  return (
    <>
      <header className="chat-head">
        <button className="icon-btn back-btn" onClick={onBack} aria-label="Voltar">
          <ArrowLeft size={18} />
        </button>
        <Avatar name={conv.name} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row" style={{ gap: 6 }}>
            <b className="ellipsis">{conv.name}</b>
            {num && <span className="chip">{num.label}</span>}
          </div>
          <div className="small muted">{formatPhone(conv.phone)}</div>
        </div>
        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          {user.role === 'gestor' ? (
            <select className="input small" style={{ width: 'auto' }} value={conv.ownerId ?? ''} onChange={(e) => assignConversation(conv.id, e.target.value || null)} aria-label="Atendente">
              <option value="">Sem atendente</option>
              {db.users
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          ) : conv.ownerId === null ? (
            <button className="btn small" onClick={() => assignConversation(conv.id, user.id)}>
              Assumir atendimento
            </button>
          ) : null}
          {deal ? (
            <button className="btn small" onClick={() => nav.openDeal(deal.id)} title="Abrir negócio">
              <ExternalLink size={14} /> {stage?.name ?? 'Negócio'}
            </button>
          ) : (
            canWrite && (
              <button
                className="btn small primary"
                onClick={() => {
                  const id = createDealFromConversation(conv.id, user.id);
                  if (id) {
                    toast('Negócio criado');
                    nav.openDeal(id);
                  }
                }}
              >
                <Plus size={14} /> Criar negócio
              </button>
            )
          )}
        </div>
      </header>
      <div className="chat-body">
        {messages.length === 0 && <div className="empty">Carregando mensagens…</div>}
        {messages.map((m) => {
          const raw = new Date(m.at).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
          const day = raw.charAt(0).toUpperCase() + raw.slice(1);
          const sep = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              {sep && <div className="day-sep">{day}</div>}
              <Bubble m={m} author={m.authorId ? db.users.find((u) => u.id === m.authorId)?.name : undefined} />
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {num && num.status !== 'conectado' && (
        <div className="alert warn" style={{ borderRadius: 0 }}>
          <AlertTriangle size={14} />
          {num.provider === 'evolution'
            ? `O número ${num.label} está desconectado. As mensagens serão enviadas quando ele voltar.`
            : `O número ${num.label} está desligado. Conecte em Configurações → WhatsApp para enviar.`}
        </div>
      )}
      {num?.provider !== 'evolution' && num?.status === 'conectado' && outside24h && (
        <div className="alert warn" style={{ borderRadius: 0 }}>
          <AlertTriangle size={14} /> Passaram mais de 24h desde a última mensagem do cliente. Pela regra do WhatsApp, só dá para responder depois que ele escrever de novo (ou com um modelo aprovado pela Meta).
        </div>
      )}
      {canWrite ? (
        <form
          className="chat-compose"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {quick.length > 0 && (
            <div style={{ position: 'relative' }}>
              <button type="button" className="icon-btn" onClick={() => setShowQuick(!showQuick)} aria-label="Respostas rápidas" title="Respostas rápidas">
                <Zap size={18} />
              </button>
              {showQuick && (
                <div className="quick-menu card">
                  {quick.map((r) => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => {
                        setText(r);
                        setShowQuick(false);
                      }}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <textarea
            className="input"
            rows={1}
            placeholder="Digite uma mensagem"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            aria-label="Mensagem"
          />
          <button className="btn primary" type="submit" disabled={!text.trim()} aria-label="Enviar">
            <Send size={16} />
          </button>
        </form>
      ) : (
        <div className="chat-compose muted small">Esta conversa é atendida por outra pessoa.</div>
      )}
    </>
  );
}

function Bubble({ m, author }: { m: Message; author?: string }) {
  const media: Record<string, string> = {
    imagem: '📷 Imagem',
    audio: '🎤 Áudio',
    video: '🎬 Vídeo',
    documento: '📄 ' + (m.fileName || 'Documento'),
    figurinha: '🖼️ Figurinha',
    localizacao: '📍 Localização',
    contato: '👤 Contato',
    outro: 'Mensagem não suportada',
  };
  const time = new Date(m.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className={`bubble ${m.direction}`}>
      {m.direction === 'out' && <div className="bubble-author">{author ?? 'Pelo celular'}</div>}
      {m.type !== 'texto' && (
        <div className="bubble-media" title="Abra no celular para ver o arquivo">
          {media[m.type]}
        </div>
      )}
      {m.text && <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div>}
      <div className="bubble-meta">
        {time}
        {m.direction === 'out' && <StatusIcon m={m} />}
      </div>
      {m.status === 'erro' && <div className="bubble-error">Não enviada{m.error ? `: ${m.error}` : ''}</div>}
    </div>
  );
}

function StatusIcon({ m }: { m: Message }) {
  if (m.status === 'pendente') return <Clock size={12} aria-label="Enviando" />;
  if (m.status === 'erro') return <AlertTriangle size={12} color="var(--bad)" aria-label="Erro" />;
  if (m.status === 'enviada') return <Check size={13} aria-label="Enviada" />;
  return <CheckCheck size={13} color={m.status === 'lida' ? 'var(--info)' : undefined} aria-label={m.status === 'lida' ? 'Lida' : 'Entregue'} />;
}

function SimulateModal({ onClose }: { onClose: () => void }) {
  const db = useDb();
  const nav = useNav();
  const [numberId, setNumberId] = useState(db.waNumbers[0]?.id ?? '');
  const [name, setName] = useState('Cliente Novo');
  const [phone, setPhone] = useState('(51) 98877-6655');
  const [text, setText] = useState('Olá! Gostaria de um orçamento de janelas para minha casa.');
  return (
    <Modal
      title="Simular cliente (demonstração)"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn primary"
            disabled={!text.trim() || !phone.trim()}
            onClick={() => {
              simulateInbound({ numberId, phone, name, type: 'texto', text });
              const conv = findConversationId(numberId, phone);
              onClose();
              if (conv) nav.setConversationId(conv);
              toast('Mensagem recebida');
            }}
          >
            Receber mensagem
          </button>
        </>
      }
    >
      <p className="muted small" style={{ marginTop: 0 }}>
        Na versão real, isto acontece sozinho quando um cliente manda mensagem. Telefone novo vira contato e negócio no funil configurado para o número.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label className="field">
          Número da Zardo
          <select className="input" value={numberId} onChange={(e) => setNumberId(e.target.value)}>
            {db.waNumbers.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid2">
          <label className="field">
            Nome no WhatsApp
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            Telefone
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        </div>
        <label className="field">
          Mensagem
          <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}

function findConversationId(numberId: string, phone: string): string | undefined {
  const key = phoneKey(phone);
  return getDb().conversations.find((c) => c.numberId === numberId && c.phone === key)?.id;
}
