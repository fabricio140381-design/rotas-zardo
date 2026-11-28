import { useMemo, useState, type ReactNode } from 'react';
import { BarChart3, CheckSquare, Kanban, LogOut, MessageCircle, Settings, Users } from 'lucide-react';
import { canSeeConversation, clearError, currentUser, logout, MODE, useDb, useSession } from './store';
import { NavContext, type Nav, type Page } from './nav';
import { Avatar, ConfirmHost, Logo, ToastHost } from './components/ui';
import { Loading, Login, Pending } from './pages/Login';
import { FunilPage } from './pages/Funil';
import { ConversasPage } from './pages/Conversas';
import { ContatosPage } from './pages/Contatos';
import { TarefasPage } from './pages/Tarefas';
import { RelatoriosPage } from './pages/Relatorios';
import { ConfigPage } from './pages/Config';
import { DealModal, NewDealModal } from './components/DealModal';
import { ContactModal } from './components/ContactModal';
import { startOfDay } from './utils';

type DealDialog = { kind: 'edit'; id: string } | { kind: 'new'; pipelineId?: string; stageId?: string; contactId?: string } | null;

export default function App() {
  const db = useDb();
  const session = useSession();
  const user = currentUser(db);
  const [pageState, setPage] = useState<{ page: Page; userId: string | null }>({ page: 'conversas', userId: null });
  // ao trocar de pessoa volta às Conversas; vendedor nunca fica em Configurações
  const page: Page = pageState.userId !== user?.id || (pageState.page === 'config' && user?.role !== 'gestor') ? 'conversas' : pageState.page;
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [dealDialog, setDealDialog] = useState<DealDialog>(null);
  const [contactDialog, setContactDialog] = useState<string | null>(null);

  const nav: Nav = useMemo(
    () => ({
      page,
      go: (p: Page) => setPage({ page: p, userId: user?.id ?? null }),
      openDeal: (id) => setDealDialog({ kind: 'edit', id }),
      newDeal: (opts) => setDealDialog({ kind: 'new', ...opts }),
      openContact: (id) => setContactDialog(id),
      openConversation: (id) => {
        setDealDialog(null);
        setContactDialog(null);
        setConversationId(id);
        setPage({ page: 'conversas', userId: user?.id ?? null });
      },
      conversationId,
      setConversationId,
    }),
    [page, user?.id, conversationId],
  );

  if (!user) {
    // na nuvem, logado mas com os dados ainda chegando
    const loading = MODE === 'nuvem' && (session.status === 'carregando' || session.status === 'pronto');
    return (
      <>
        {session.status === 'pendente' ? <Pending /> : loading ? <Loading /> : <Login />}
        <ToastHost />
      </>
    );
  }

  const tomorrow = startOfDay(new Date()).getTime() + 86_400_000;
  const dueCount = db.tasks.filter((t) => !t.doneAt && t.ownerId === user.id && new Date(t.dueAt).getTime() < tomorrow).length;

  const unanswered = db.conversations.filter((c) => c.unread > 0 && canSeeConversation(user, c)).length;
  const items: { id: Page; label: string; icon: ReactNode; badge?: number; gestor?: boolean }[] = [
    { id: 'conversas', label: 'Conversas', icon: <MessageCircle size={18} />, badge: unanswered },
    { id: 'funil', label: 'Funil', icon: <Kanban size={18} /> },
    { id: 'contatos', label: 'Contatos', icon: <Users size={18} /> },
    { id: 'tarefas', label: 'Tarefas', icon: <CheckSquare size={18} />, badge: dueCount },
    { id: 'relatorios', label: 'Relatórios', icon: <BarChart3 size={18} /> },
    { id: 'config', label: 'Configurações', icon: <Settings size={18} />, gestor: true },
  ];

  return (
    <NavContext.Provider value={nav}>
      <div className="app">
        <aside className="sidebar">
          <div className="logo">
            <Logo />
            <span>
              Zardo CRM
              <small>Esquadrias</small>
            </span>
          </div>
          {items
            .filter((i) => !i.gestor || user.role === 'gestor')
            .map((i) => (
              <button key={i.id} className={`nav-btn ${page === i.id ? 'active' : ''}`} onClick={() => nav.go(i.id)} title={i.label}>
                {i.icon}
                <span className="lbl">{i.label}</span>
                {!!i.badge && <span className="nav-badge">{i.badge}</span>}
              </button>
            ))}
          <div className="sidebar-foot">
            <Avatar name={user.name} />
            <div className="who">
              <b>{user.name}</b>
              <span>{user.role === 'gestor' ? 'Gestor' : 'Vendedor'}</span>
            </div>
            <button className="side-icon" onClick={logout} title="Sair" aria-label="Sair">
              <LogOut size={17} />
            </button>
          </div>
        </aside>
        <header className="topbar">
          <div className="logo">
            <Logo size={28} />
            <span>Zardo CRM</span>
          </div>
          <Avatar name={user.name} />
          <button className="side-icon" onClick={logout} title="Sair" aria-label="Sair">
            <LogOut size={17} />
          </button>
        </header>
        <main className="main">
          {session.error && (
            <div className="alert bad" role="alert" style={{ marginBottom: 14 }}>
              <span style={{ flex: 1 }}>{session.error}</span>
              <button className="icon-btn" onClick={clearError} aria-label="Fechar aviso">
                ×
              </button>
            </div>
          )}
          {page === 'conversas' && <ConversasPage />}
          {page === 'funil' && <FunilPage />}
          {page === 'contatos' && <ContatosPage />}
          {page === 'tarefas' && <TarefasPage />}
          {page === 'relatorios' && <RelatoriosPage />}
          {page === 'config' && user.role === 'gestor' && <ConfigPage />}
        </main>
      </div>
      {dealDialog?.kind === 'edit' && <DealModal dealId={dealDialog.id} onClose={() => setDealDialog(null)} />}
      {dealDialog?.kind === 'new' && (
        <NewDealModal
          pipelineId={dealDialog.pipelineId}
          stageId={dealDialog.stageId}
          contactId={dealDialog.contactId}
          onClose={() => setDealDialog(null)}
          onCreated={(id) => setDealDialog({ kind: 'edit', id })}
        />
      )}
      {contactDialog && <ContactModal contactId={contactDialog} onClose={() => setContactDialog(null)} />}
      <ConfirmHost />
      <ToastHost />
    </NavContext.Provider>
  );
}
