import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Plus, RotateCcw, Smartphone, Trash2, Upload } from 'lucide-react';
import {
  addPipeline,
  addStage,
  deletePipeline,
  deleteStage,
  exportJson,
  importJson,
  moveStage,
  renamePipeline,
  addWaNumber,
  connectWaNumber,
  currentUser,
  deleteWaNumber,
  disconnectWaNumber,
  MODE,
  updateWaNumber,
  verifyWaNumber,
  resetDemo,
  saveUser,
  setSettings,
  stagesOf,
  updateStage,
  useDb,
} from '../store';
import type { Role, StageKind, WaNumber } from '../types';
import { formatPhone } from '../utils';
import { confirmDialog, toast } from '../components/ui';

const KIND_LABEL: Record<StageKind, string> = { aberta: 'Em andamento', ganho: 'Fecha como GANHO', perdido: 'Fecha como PERDIDO' };

export function ConfigPage() {
  return (
    <>
      <div className="page-head">
        <h1>Configurações</h1>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <WhatsApp />
        <Funis />
        <Equipe />
        <div className="charts">
          <ListEditor title="Motivos de perda" field="lossReasons" />
          <ListEditor title="Origens de lead" field="origins" />
        </div>
        <ListEditor title="Respostas rápidas do WhatsApp" field="quickReplies" />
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

function ListEditor({ title, field }: { title: string; field: 'lossReasons' | 'origins' | 'quickReplies' }) {
  const db = useDb();
  const [text, setText] = useState('');
  const list = db.settings[field] ?? [];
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

const STATUS_LABEL: Record<WaNumber['status'], [string, string]> = {
  conectado: ['Conectado', 'ok'],
  aguardando_qr: ['Aguardando leitura do QR Code', 'warn'],
  desconectado: ['Desconectado', 'bad'],
};

function WhatsApp() {
  const db = useDb();
  const pipelines = [...db.pipelines].sort((a, b) => a.order - b.order);
  const [label, setLabel] = useState('');
  const [provider, setProvider] = useState<'meta' | 'evolution'>('meta');
  const [checking, setChecking] = useState<string | null>(null);
  const webhookUrl = `${window.location.origin}/.netlify/functions/whatsapp-webhook`;
  return (
    <div className="card card-pad">
      <h3 className="section-title">WhatsApp</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        Cada número da Zardo é ligado pela API oficial do WhatsApp (Meta) ou por QR Code. Mensagens de clientes novos criam o contato e um negócio no funil escolhido.
        {MODE === 'nuvem' && ' Números por QR Code dependem do servidor do WhatsApp (pasta whatsapp-ponte) estar ligado.'}
      </p>
      {MODE === 'nuvem' && (
        <div className="alert" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          <span>
            API oficial: no painel da Meta, em <b>WhatsApp → Configuração</b>, use esta URL de retorno (webhook) e o mesmo token de verificação configurado no Netlify (META_VERIFY_TOKEN):
          </span>
          <code className="mono" style={{ userSelect: 'all', overflowWrap: 'anywhere' }}>{webhookUrl}</code>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              navigator.clipboard?.writeText(webhookUrl).then(
                () => toast('URL copiada'),
                () => toast('Selecione e copie a URL'),
              );
            }}
          >
            Copiar
          </button>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 420px), 1fr))', gap: 12 }}>
        {db.waNumbers.map((n) => {
          const [statusText, statusClass] = STATUS_LABEL[n.status];
          const stages = db.stages.filter((s) => s.pipelineId === n.pipelineId && s.kind === 'aberta').sort((a, b) => a.order - b.order);
          const busy = n.command !== null;
          return (
            <div key={n.id} className="card card-pad" style={{ boxShadow: 'none', background: 'var(--panel-2)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row">
                <Smartphone size={18} />
                <input className="input" style={{ fontWeight: 600 }} defaultValue={n.label} onBlur={(e) => e.target.value.trim() && updateWaNumber(n.id, { label: e.target.value.trim() })} aria-label="Nome do número" />
                <button
                  className="icon-btn"
                  aria-label="Excluir número"
                  onClick={async () => {
                    if (!(await confirmDialog(`Excluir o número "${n.label}"? As conversas continuam salvas.`, 'Excluir'))) return;
                    const err = deleteWaNumber(n.id);
                    if (err) toast(err);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="row wrap">
                <span className={`chip ${statusClass}`}>{statusText}</span>
                {n.phone && <span className="small muted">{formatPhone(n.phone)}</span>}
                <span className="chip">{n.provider === 'evolution' ? 'QR Code' : 'API oficial'}</span>
                <span className="spacer" />
                {n.provider !== 'evolution' ? (
                  n.status === 'conectado' && (
                    <button className="btn small" onClick={() => disconnectWaNumber(n.id)}>
                      Desligar
                    </button>
                  )
                ) : n.status === 'desconectado' ? (
                  <button className="btn primary small" disabled={busy} onClick={() => connectWaNumber(n.id)}>
                    {busy ? 'Gerando QR Code…' : 'Conectar'}
                  </button>
                ) : (
                  <button className="btn small" disabled={busy} onClick={() => disconnectWaNumber(n.id)}>
                    {busy && n.command === 'desconectar' ? 'Desconectando…' : 'Desconectar'}
                  </button>
                )}
              </div>
              {n.provider !== 'evolution' && (
                <form
                  className="row wrap"
                  style={{ alignItems: 'flex-end' }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const input = (e.currentTarget.elements.namedItem('pnid') as HTMLInputElement).value.trim();
                    if (input !== (n.phoneNumberId ?? '')) updateWaNumber(n.id, { phoneNumberId: input });
                    setChecking(n.id);
                    // aguarda a gravação antes de pedir a verificação
                    await new Promise((r) => setTimeout(r, 600));
                    const err = await verifyWaNumber(n.id);
                    setChecking(null);
                    toast(err ?? 'Número conectado à API oficial do WhatsApp.');
                  }}
                >
                  <label className="field" style={{ flex: '1 1 220px' }}>
                    Identificação do número (Phone Number ID)
                    <input name="pnid" className="input mono" defaultValue={n.phoneNumberId ?? ''} placeholder="ex.: 123456789012345" inputMode="numeric" />
                  </label>
                  <button className="btn primary" type="submit" disabled={checking === n.id}>
                    {checking === n.id ? 'Verificando…' : n.status === 'conectado' ? 'Verificar de novo' : 'Conectar'}
                  </button>
                </form>
              )}
              {n.status === 'aguardando_qr' && (
                <div className="row wrap" style={{ alignItems: 'flex-start' }}>
                  {n.qr ? <img className="qr" src={n.qr} alt="QR Code para conectar o WhatsApp" /> : <div className="qr empty">Gerando…</div>}
                  <ol className="small" style={{ margin: 0, paddingLeft: 18, flex: 1, minWidth: 180 }}>
                    <li>Abra o WhatsApp no celular deste número.</li>
                    <li>Toque em ⋮ ou Configurações → Aparelhos conectados.</li>
                    <li>Toque em Conectar um aparelho e aponte para o QR Code.</li>
                  </ol>
                </div>
              )}
              <div className="grid3">
                <label className="field">
                  Leads novos no funil
                  <select
                    className="input"
                    value={n.pipelineId}
                    onChange={(e) => {
                      const first = db.stages.filter((s) => s.pipelineId === e.target.value && s.kind === 'aberta').sort((a, b) => a.order - b.order)[0];
                      if (first) updateWaNumber(n.id, { pipelineId: e.target.value, stageId: first.id });
                    }}
                  >
                    {pipelines.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Etapa
                  <select className="input" value={n.stageId} onChange={(e) => updateWaNumber(n.id, { stageId: e.target.value })}>
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Atendente padrão
                  <select className="input" value={n.defaultOwnerId ?? ''} onChange={(e) => updateWaNumber(n.id, { defaultOwnerId: e.target.value || null })}>
                    <option value="">Sem dono (todos veem)</option>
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
            </div>
          );
        })}
      </div>
      <form
        className="row"
        style={{ marginTop: 12, maxWidth: 640 }}
        onSubmit={(e) => {
          e.preventDefault();
          const p = pipelines[0];
          const st = p && db.stages.filter((s) => s.pipelineId === p.id && s.kind === 'aberta').sort((a, b) => a.order - b.order)[0];
          if (!label.trim() || !p || !st) return;
          addWaNumber(label.trim(), p.id, st.id, null, provider);
          setLabel('');
          toast(provider === 'meta' ? 'Número adicionado. Informe o Phone Number ID e clique em Conectar.' : 'Número adicionado. Clique em Conectar para ler o QR Code.');
        }}
      >
        <input className="input" placeholder="Nome do número (ex.: Vendas, Assistência)" value={label} onChange={(e) => setLabel(e.target.value)} />
        <select className="input" style={{ width: 'auto' }} value={provider} onChange={(e) => setProvider(e.target.value as 'meta' | 'evolution')} aria-label="Tipo de conexão">
          <option value="meta">API oficial (Meta)</option>
          <option value="evolution">QR Code (servidor próprio)</option>
        </select>
        <button className="btn primary" type="submit">
          <Plus size={14} /> Número
        </button>
      </form>
    </div>
  );
}
