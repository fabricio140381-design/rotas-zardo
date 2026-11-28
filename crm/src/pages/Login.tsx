import { useState, type ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { login, logout, MODE, useDb, useSession } from '../store';
import { resetPassword, signIn, signUp } from '../cloud';
import { Avatar, Logo } from '../components/ui';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="login">
      <aside className="login-art">
        <div className="panes" aria-hidden="true" />
        <div className="brand">
          <Logo />
          Zardo CRM
        </div>
        <div>
          <h2>Do primeiro “oi” no WhatsApp à obra entregue.</h2>
          <p>Conversas, funil de vendas, visitas técnicas e orçamentos da Zardo Esquadrias num só lugar.</p>
        </div>
        <div className="specs" aria-hidden="true">
          <span>
            <b>WhatsApp</b>vários números
          </span>
          <span>
            <b>Funil</b>do lead à venda
          </span>
          <span>
            <b>Equipe</b>em tempo real
          </span>
        </div>
      </aside>
      <main className="login-form">
        <div className="box">{children}</div>
      </main>
    </div>
  );
}

export function Login() {
  return MODE === 'nuvem' ? <CloudLogin /> : <LocalLogin />;
}

/** Modo local: escolhe quem está usando. */
function LocalLogin() {
  const db = useDb();
  const users = db.users.filter((u) => u.active);
  return (
    <Shell>
      <h1>Entrar</h1>
      <p className="muted" style={{ margin: '6px 0 0' }}>
        Escolha quem está usando.
      </p>
      <div className="user-pick">
        {users.map((u) => (
          <button key={u.id} onClick={() => login(u.id)}>
            <Avatar name={u.name} />
            <span style={{ flex: 1 }}>
              <b>{u.name}</b>
              <div className="muted small">{u.email}</div>
            </span>
            <span className={`chip ${u.role === 'gestor' ? 'blue' : ''}`}>{u.role === 'gestor' ? 'Gestor' : 'Vendedor'}</span>
          </button>
        ))}
      </div>
      <p className="muted small" style={{ marginTop: 18, marginBottom: 0 }}>
        Modo local: os dados ficam salvos neste navegador.
      </p>
    </Shell>
  );
}

/** Modo nuvem: e-mail e senha (Firebase). */
function CloudLogin() {
  const [mode, setMode] = useState<'entrar' | 'criar' | 'esqueci'>('entrar');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'erro' | 'ok'; text: string } | null>(null);

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    let err: string | null = null;
    if (mode === 'entrar') err = await signIn(email, password);
    else if (mode === 'criar') err = await signUp(name, email, password);
    else {
      err = await resetPassword(email);
      if (!err) setMsg({ kind: 'ok', text: 'Enviamos um link para redefinir a senha. Confira seu e-mail.' });
    }
    if (err) setMsg({ kind: 'erro', text: err });
    setBusy(false);
  };

  const titles = { entrar: 'Entrar', criar: 'Criar conta', esqueci: 'Recuperar senha' };
  const valid = email.includes('@') && (mode === 'esqueci' || password.length >= 6) && (mode !== 'criar' || name.trim().length > 1);

  return (
    <Shell>
      <h1 style={{ marginBottom: 18 }}>{titles[mode]}</h1>
      <form
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) void submit();
        }}
      >
        {mode === 'criar' && (
          <label className="field">
            Seu nome
            <input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label className="field">
          E-mail
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@zardo.com.br" />
        </label>
        {mode !== 'esqueci' && (
          <label className="field">
            Senha
            <input
              className="input"
              type="password"
              autoComplete={mode === 'criar' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'criar' ? 'Mínimo de 6 caracteres' : ''}
            />
          </label>
        )}
        {msg && (
          <div className={`alert ${msg.kind === 'erro' ? 'bad' : 'ok'}`} role="alert">
            {msg.text}
          </div>
        )}
        <button className="btn primary" type="submit" disabled={!valid || busy} style={{ height: 40, marginTop: 4 }}>
          {busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : mode === 'criar' ? 'Criar conta' : 'Enviar link'}
        </button>
      </form>
      <div className="row wrap small" style={{ justifyContent: 'space-between', marginTop: 14 }}>
        {mode !== 'entrar' ? (
          <button className="btn ghost small" onClick={() => setMode('entrar')}>
            Já tenho conta
          </button>
        ) : (
          <button className="btn ghost small" onClick={() => setMode('criar')}>
            Criar conta
          </button>
        )}
        {mode !== 'esqueci' && (
          <button className="btn ghost small" onClick={() => setMode('esqueci')}>
            Esqueci minha senha
          </button>
        )}
      </div>
      {mode === 'criar' && (
        <p className="muted small" style={{ marginBottom: 0 }}>
          Depois de criar a conta, o gestor precisa liberar o seu acesso.
        </p>
      )}
    </Shell>
  );
}

export function Loading() {
  return (
    <Shell>
      <p className="muted" style={{ margin: 0 }}>Carregando…</p>
    </Shell>
  );
}

export function Pending() {
  const s = useSession();
  return (
    <Shell>
      <h1 style={{ marginBottom: 10 }}>Aguardando liberação</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Sua conta <b style={{ color: 'var(--text)' }}>{s.email}</b> foi criada. Peça ao gestor para liberar o seu acesso em <b>Configurações → Equipe</b>. Esta tela atualiza sozinha.
      </p>
      <button className="btn" onClick={logout}>
        <LogOut size={15} /> Sair
      </button>
    </Shell>
  );
}
