import { useMemo, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { canSeeDeal, currentUser, useDb } from '../store';
import { useNav } from '../nav';
import { Avatar } from '../components/ui';
import { fmtDate, money, normalize } from '../utils';

export function ContatosPage() {
  const db = useDb();
  const user = currentUser(db)!;
  const nav = useNav();
  const [q, setQ] = useState('');

  const stats = useMemo(() => {
    const m = new Map<string, { open: number; won: number; total: number }>();
    for (const d of db.deals) {
      if (!d.contactId || !canSeeDeal(user, d)) continue;
      const s = m.get(d.contactId) ?? { open: 0, won: 0, total: 0 };
      s.total++;
      if (d.status === 'aberto') s.open++;
      if (d.status === 'ganho') s.won += d.value;
      m.set(d.contactId, s);
    }
    return m;
  }, [db.deals, user]);

  const list = db.contacts
    .filter((c) => !q || normalize(`${c.name} ${c.phone} ${c.email} ${c.company} ${c.city}`).includes(normalize(q)))
    .sort((a, b) => a.name.localeCompare(b.name));

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [['Nome', 'Telefone', 'E-mail', 'Empresa', 'Cidade', 'Criado em'], ...list.map((c) => [c.name, c.phone, c.email, c.company, c.city, fmtDate(c.createdAt)])];
    const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'contatos-zardo.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <div className="page-head">
        <h1>Contatos</h1>
        <button className="btn" onClick={exportCsv}>
          <Download size={16} /> Exportar CSV
        </button>
        <button className="btn primary" onClick={() => nav.openContact('novo')}>
          <Plus size={16} /> Novo contato
        </button>
      </div>
      <div className="row" style={{ position: 'relative', maxWidth: 380, marginBottom: 12 }}>
        <Search size={15} style={{ position: 'absolute', left: 10, color: 'var(--muted)' }} />
        <input className="input" style={{ paddingLeft: 32 }} placeholder="Buscar por nome, telefone, e-mail, cidade…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Telefone</th>
              <th>Cidade</th>
              <th>Negócios abertos</th>
              <th>Total comprado</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => {
              const s = stats.get(c.id);
              return (
                <tr key={c.id} className="click" onClick={() => nav.openContact(c.id)}>
                  <td>
                    <div className="row">
                      <Avatar name={c.name} />
                      <div>
                        <b>{c.name}</b>
                        {c.company && <div className="muted small">{c.company}</div>}
                      </div>
                    </div>
                  </td>
                  <td>{c.phone || '—'}</td>
                  <td>{c.city || '—'}</td>
                  <td>{s?.open ? <span className="chip blue">{s.open}</span> : <span className="muted">0</span>}</td>
                  <td>{s?.won ? money(s.won) : <span className="muted">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty">Nenhum contato encontrado.</div>}
      </div>
      <p className="muted small">{list.length} contato(s)</p>
    </>
  );
}
