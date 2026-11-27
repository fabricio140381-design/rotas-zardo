import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  addPipeline,
  addStage,
  deletePipeline,
  deleteStage,
  exportJson,
  importJson,
  moveStage,
  renamePipeline,
  currentUser,
  MODE,
  resetDemo,
  saveUser,
  setSettings,
  stagesOf,
  updateStage,
  useDb,
} from '../store';
import type { Role, StageKind } from '../types';
import { confirmDialog, toast } from '../components/ui';

const KIND_LABEL: Record<StageKind, string> = { aberta: 'Em andamento', ganho: 'Fecha como GANHO', perdido: 'Fecha como PERDIDO' };

export function ConfigPage() {
  return (
    <>
      <div className="page-head">
        <h1>Configurações</h1>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Funis />
        <Equipe />
        <div className="charts">
          <ListEditor title="Motivos de perda" field="lossReasons" />
          <ListEditor title="Origens de lead" field="origins" />
        </div>
        <Backup />
      </div>
    </>
  );
}

function Funis() {
  const db = useDb();
  const [newPipe, setNewPipe] = useState('');
  const [newStage, setNewStage] = useState<Record<string, string>>({});
  const pipelines = [...db.pipelines].sort((a, b) => a.order - b.order);
  return (
    <div className="card card-pad">
      <h3 className="section-title">Funis e etapas</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 460px), 1fr))', gap: 12 }}>
        {pipelines.map((p) => {
          const stages = stagesOf(db, p.id);
          return (
            <div key={p.id} className="card card-pad" style={{ boxShadow: 'none', background: 'var(--panel-2)' }}>
              <div className="row" style={{ marginBottom: 10 }}>
                <input className="input" style={{ fontWeight: 600 }} defaultValue={p.name} onBlur={(e) => e.target.value.trim() && renamePipeline(p.id, e.target.value.trim())} aria-label="Nome do funil" />
                <button
                  className="icon-btn"
                  aria-label="Excluir funil"
                  title="Excluir funil"
                  onClick={async () => {
                    if (!(await confirmDialog(`Excluir o funil "${p.name}"?`, 'Excluir'))) return;
                    const err = deletePipeline(p.id);
                    if (err) toast(err);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              {stages.map((s, i) => {
                const count = db.deals.filter((d) => d.stageId === s.id).length;
                return (
                  <div key={s.id} className="row" style={{ marginBottom: 6 }}>
                    <input className="input" style={{ flex: 1, minWidth: 120 }} defaultValue={s.name} onBlur={(e) => e.target.value.trim() && updateStage(s.id, { name: e.target.value.trim() })} aria-label="Nome da etapa" />
                    <select className="input" style={{ width: 150, flex: 'none' }} value={s.kind} onChange={(e) => updateStage(s.id, { kind: e.target.value as StageKind })} aria-label="Tipo da etapa">
                      {(Object.keys(KIND_LABEL) as StageKind[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                    <span className="chip" title="Negócios nesta etapa">{count}</span>
                    <button className="icon-btn" disabled={i === 0} onClick={() => moveStage(s.id, -1)} aria-label="Subir">
                      <ArrowUp size={15} />
                    </button>
                    <button className="icon-btn" disabled={i === stages.length - 1} onClick={() => moveStage(s.id, 1)} aria-label="Descer">
                      <ArrowDown size={15} />
                    </button>
                    <button
                      className="icon-btn"
                      aria-label="Excluir etapa"
                      onClick={() => {
                        const err = deleteStage(s.id);
                        if (err) toast(err);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
              <form
                className="row"
                style={{ marginTop: 8 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = (newStage[p.id] ?? '').trim();
                  if (!name) return;
                  addStage(p.id, name, 'aberta');
                  setNewStage({ ...newStage, [p.id]: '' });
                }}
              >
                <input className="input" placeholder="Nova etapa" value={newStage[p.id] ?? ''} onChange={(e) => setNewStage({ ...newStage, [p.id]: e.target.value })} />
                <button className="btn" type="submit">
                  <Plus size={14} /> Etapa
                </button>
              </form>
            </div>
          );
        })}
      </div>
      <form
        className="row"
        style={{ marginTop: 12, maxWidth: 420 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!newPipe.trim()) return;
          addPipeline(newPipe.trim());
          setNewPipe('');
          toast('Funil criado');
        }}
      >
        <input className="input" placeholder="Nome do novo funil" value={newPipe} onChange={(e) => setNewPipe(e.target.value)} />
        <button className="btn primary" type="submit">
          <Plus size={14} /> Funil
        </button>
      </form>
    </div>
  );
}

function Equipe() {
  const db = useDb();
  const me = currentUser(db);
  const [form, setForm] = useState({ name: '', email: '', role: 'vendedor' as Role });
  const pending = db.users.filter((u) => !u.active);
  return (
    <div className="card card-pad">
      <h3 className="section-title">Equipe</h3>
      {MODE === 'nuvem' && (
        <p className="muted small" style={{ marginTop: 0 }}>
          Para adicionar alguém, peça para a pessoa abrir o sistema e clicar em <b>Criar conta</b>. Ela aparece aqui como pendente; marque <b>Ativo</b> para liberar o acesso.
          {pending.length > 0 && (
            <span className="chip warn" style={{ marginLeft: 6 }}>
              {pending.length} aguardando liberação
            </span>
          )}
        </p>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Papel</th>
              <th>Ativo</th>
            </tr>
          </thead>
          <tbody>
            {db.users.map((u) => (
              <tr key={u.id}>
                <td>
                  <input className="input" defaultValue={u.name} onBlur={(e) => e.target.value.trim() && saveUser({ ...u, name: e.target.value.trim() })} aria-label="Nome" />
                </td>
                <td>
                  {MODE === 'nuvem' ? (
                    u.email
                  ) : (
                    <input className="input" defaultValue={u.email} onBlur={(e) => saveUser({ ...u, email: e.target.value.trim() })} aria-label="E-mail" />
                  )}
                </td>
                <td>
                  <select
                    className="input"
                    value={u.role}
                    disabled={u.id === me?.id}
                    onChange={(e) => {
                      const role = e.target.value as Role;
                      if (role !== 'gestor' && db.users.filter((x) => x.role === 'gestor' && x.active).length <= 1 && u.role === 'gestor') return toast('É preciso ter pelo menos um gestor ativo.');
                      saveUser({ ...u, role });
                    }}
                  >
                    <option value="gestor">Gestor (vê tudo)</option>
                    <option value="vendedor">Vendedor (vê os seus)</option>
                  </select>
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={u.active}
                    disabled={u.id === me?.id}
                    onChange={(e) => {
                      if (!e.target.checked && u.role === 'gestor' && db.users.filter((x) => x.role === 'gestor' && x.active).length <= 1) return toast('É preciso ter pelo menos um gestor ativo.');
                      saveUser({ ...u, active: e.target.checked });
                    }}
                    aria-label="Ativo"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {MODE === 'local' && (
      <form
        className="row wrap"
        style={{ marginTop: 10 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!form.name.trim() || !form.email.trim()) return;
          saveUser({ name: form.name.trim(), email: form.email.trim(), role: form.role });
          setForm({ name: '', email: '', role: 'vendedor' });
          toast('Pessoa adicionada');
        }}
      >
        <input className="input" style={{ flex: '1 1 160px' }} placeholder="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="input" style={{ flex: '1 1 200px' }} placeholder="E-mail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <select className="input" style={{ width: 'auto' }} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
          <option value="vendedor">Vendedor</option>
          <option value="gestor">Gestor</option>
        </select>
        <button className="btn primary" type="submit">
          <Plus size={14} /> Adicionar
        </button>
      </form>
      )}
    </div>
  );
}

function ListEditor({ title, field }: { title: string; field: 'lossReasons' | 'origins' }) {
  const db = useDb();
  const [text, setText] = useState('');
  const list = db.settings[field];
  return (
    <div className="card card-pad">
      <h3 className="section-title">{title}</h3>
      <div className="row wrap" style={{ marginBottom: 10 }}>
        {list.map((x) => (
          <span key={x} className="chip blue">
            {x}
            <button className="icon-btn" style={{ padding: 0 }} aria-label={`Remover ${x}`} onClick={() => setSettings({ [field]: list.filter((y) => y !== x) })}>
              ×
            </button>
          </span>
        ))}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const v = text.trim();
          if (v && !list.includes(v)) setSettings({ [field]: [...list, v] });
          setText('');
        }}
      >
        <input className="input" placeholder="Adicionar" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit">
          <Plus size={14} />
        </button>
      </form>
    </div>
  );
}

function Backup() {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="card card-pad">
      <h3 className="section-title">Backup dos dados</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        {MODE === 'local'
          ? 'No modo local, os dados ficam neste navegador. Baixe um backup com frequência, ou para levar os dados a outro computador.'
          : 'Os dados ficam na nuvem (Firebase). Baixe um backup quando quiser. "Importar dados" traz um backup do modo local: os responsáveis são ligados pelo e-mail da equipe.'}
      </p>
      <div className="row wrap">
        <button
          className="btn"
          onClick={() => {
            const blob = new Blob([exportJson()], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `zardo-crm-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          <Download size={15} /> Baixar backup
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          <Upload size={15} /> {MODE === 'local' ? 'Restaurar backup' : 'Importar dados'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (!(await confirmDialog(MODE === 'local' ? 'Restaurar este backup substitui todos os dados atuais. Continuar?' : 'Importar este arquivo substitui funis, contatos, negócios, notas e tarefas atuais (a equipe é mantida). Continuar?', 'Substituir dados'))) return;
            const err = importJson(await file.text());
            toast(err ?? 'Backup restaurado');
          }}
        />
        <span className="spacer" />
        {MODE === 'local' && (
        <button
          className="btn bad"
          onClick={async () => {
            if (await confirmDialog('Apagar tudo e voltar aos dados de demonstração?', 'Apagar tudo')) resetDemo();
          }}
        >
          <RotateCcw size={15} /> Restaurar demonstração
        </button>
        )}
      </div>
    </div>
  );
}
