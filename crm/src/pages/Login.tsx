import { login, useDb } from '../store';
import { Avatar } from '../components/ui';

/**
 * Entrada no modo local: escolhe quem está usando.
 * Com o banco na nuvem (etapa 2) isto vira login com e-mail e senha.
 */
export function Login() {
  const db = useDb();
  const users = db.users.filter((u) => u.active);
  return (
    <div className="login">
      <div className="box">
        <div className="row" style={{ gap: 12 }}>
          <span className="logo-mark" style={{ color: '#fff', width: 40, height: 40, fontSize: 20 }}>
            Z
          </span>
          <div>
            <h1 style={{ fontSize: 22 }}>Zardo CRM</h1>
            <div className="muted small">Funil, clientes e equipe num só lugar</div>
          </div>
        </div>
        <p className="muted" style={{ marginTop: 20, marginBottom: 0 }}>
          Quem está usando?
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
      </div>
    </div>
  );
}
