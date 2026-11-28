import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { currentUser, stagesOf, useDb, visibleDeals } from '../store';
import { CHANNEL_LABEL, type Channel } from '../types';
import { daysBetween, inRange, money, moneyShort, periodRange, PERIOD_LABEL, type Period } from '../utils';

/** Cores dos gráficos lidas dos tokens do CSS, para acompanhar o tema claro/escuro. */
function useChartColors() {
  const read = () => {
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
    return { accent: v('--accent', '#985826'), ok: v('--ok', '#157a3c'), bad: v('--bad', '#bf3329'), muted: v('--muted', '#6a717d'), line: v('--line-strong', '#ddd'), hover: v('--hover', '#eee') };
  };
  const [c, setC] = useState(read);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setC(read());
    mq.addEventListener('change', on);
    const mo = new MutationObserver(on);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      mq.removeEventListener('change', on);
      mo.disconnect();
    };
  }, []);
  return c;
}

export function RelatoriosPage() {
  const db = useDb();
  const c = useChartColors();
  const axis = { tick: { fill: c.muted, fontSize: 12 }, axisLine: false, tickLine: false } as const;
  const grid = { stroke: c.line, strokeDasharray: '2 4' };
  const tip = { cursor: { fill: c.hover } };
  const user = currentUser(db)!;
  const [period, setPeriod] = useState<Period>('mes_atual');
  const [pipelineId, setPipelineId] = useState<string>('todos');

  const range = periodRange(period);
  const all = visibleDeals(db, user).filter((d) => pipelineId === 'todos' || d.pipelineId === pipelineId);
  const won = all.filter((d) => d.status === 'ganho' && inRange(d.closedAt, range));
  const lost = all.filter((d) => d.status === 'perdido' && inRange(d.closedAt, range));
  const created = all.filter((d) => inRange(d.createdAt, range));
  const open = all.filter((d) => d.status === 'aberto');
  const wonValue = won.reduce((s, d) => s + d.value, 0);
  const conv = won.length + lost.length ? (won.length / (won.length + lost.length)) * 100 : null;
  const cycle = won.length ? won.reduce((s, d) => s + daysBetween(d.createdAt, d.closedAt!), 0) / won.length : null;
  const now = Date.now();
  const lateTasks = db.tasks.filter((t) => !t.doneAt && new Date(t.dueAt).getTime() < now && (user.role === 'gestor' || t.ownerId === user.id)).length;

  const byMonth = useMemo(() => {
    const out: { mes: string; valor: number; qtd: number }[] = [];
    const d = new Date();
    for (let i = 5; i >= 0; i--) {
      const a = new Date(d.getFullYear(), d.getMonth() - i, 1);
      const b = new Date(d.getFullYear(), d.getMonth() - i + 1, 1);
      const ws = all.filter((x) => x.status === 'ganho' && inRange(x.closedAt, [a, b]));
      out.push({ mes: a.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), valor: ws.reduce((s, x) => s + x.value, 0), qtd: ws.length });
    }
    return out;
  }, [all]);

  const byChannel = (Object.keys(CHANNEL_LABEL) as Channel[])
    .map((c) => ({
      canal: CHANNEL_LABEL[c],
      novos: created.filter((d) => d.channel === c).length,
      vendas: won.filter((d) => d.channel === c).length,
    }))
    .filter((x) => x.novos || x.vendas);

  const lossReasons = Object.entries(
    lost.reduce<Record<string, number>>((acc, d) => {
      const k = d.lossReason || 'Sem motivo';
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {}),
  )
    .map(([motivo, qtd]) => ({ motivo, qtd }))
    .sort((a, b) => b.qtd - a.qtd);

  const funnelPipe = pipelineId === 'todos' ? [...db.pipelines].sort((a, b) => a.order - b.order)[0]?.id ?? '' : pipelineId;
  const funnel = stagesOf(db, funnelPipe)
    .filter((s) => s.kind === 'aberta')
    .map((s) => {
      const ds = open.filter((d) => d.stageId === s.id);
      return { etapa: s.name, qtd: ds.length, valor: ds.reduce((acc, d) => acc + d.value, 0) };
    });

  const ranking = db.users
    .filter((u) => u.active)
    .map((u) => {
      const w = won.filter((d) => d.ownerId === u.id);
      const l = lost.filter((d) => d.ownerId === u.id);
      const o = open.filter((d) => d.ownerId === u.id);
      return {
        u,
        qtd: w.length,
        valor: w.reduce((s, d) => s + d.value, 0),
        conv: w.length + l.length ? (w.length / (w.length + l.length)) * 100 : null,
        carteira: o.reduce((s, d) => s + d.value, 0),
        abertos: o.length,
      };
    })
    .filter((r) => user.role === 'gestor' || r.u.id === user.id)
    .sort((a, b) => b.valor - a.valor);

  return (
    <>
      <div className="page-head">
        <h1>Relatórios</h1>
        <select className="input" style={{ width: 'auto' }} value={pipelineId} onChange={(e) => setPipelineId(e.target.value)} aria-label="Funil">
          <option value="todos">Todos os funis</option>
          {db.pipelines.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select className="input" style={{ width: 'auto' }} value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Período">
          {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABEL[p]}
            </option>
          ))}
        </select>
      </div>
      {user.role !== 'gestor' && <p className="muted small" style={{ marginTop: -8 }}>Mostrando só os seus números.</p>}

      <div className="kpis">
        <Kpi label="Vendas" value={money(wonValue)} sub={`${won.length} negócio(s) ganho(s)`} color="var(--ok)" />
        <Kpi label="Ticket médio" value={won.length ? money(wonValue / won.length) : '—'} />
        <Kpi label="Conversão" value={conv === null ? '—' : `${conv.toFixed(0)}%`} sub="ganhos ÷ (ganhos + perdidos)" />
        <Kpi label="Perdidos" value={String(lost.length)} sub={money(lost.reduce((s, d) => s + d.value, 0))} color="var(--bad)" />
        <Kpi label="Novos negócios" value={String(created.length)} sub={PERIOD_LABEL[period].toLowerCase()} />
        <Kpi label="Carteira aberta hoje" value={moneyShort(open.reduce((s, d) => s + d.value, 0))} sub={`${open.length} negócio(s)`} color="var(--accent)" />
        <Kpi label="Ciclo médio de venda" value={cycle === null ? '—' : `${cycle.toFixed(0)} dias`} sub="da criação ao ganho" />
        <Kpi label="Tarefas atrasadas" value={String(lateTasks)} color={lateTasks ? 'var(--bad)' : undefined} />
      </div>

      <div className="charts">
        <ChartCard title="Vendas por mês (últimos 6 meses)">
          <BarChart data={byMonth}>
            <CartesianGrid {...grid} vertical={false} />
            <XAxis {...axis} dataKey="mes" />
            <YAxis {...axis} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)} mil` : String(v))} width={56} />
            <Tooltip {...tip} formatter={(v) => money(Number(v))} />
            <Bar dataKey="valor" name="Vendido" fill={c.ok} radius={[5, 5, 0, 0]} maxBarSize={44} />
          </BarChart>
        </ChartCard>
        <ChartCard title="Negócios em aberto por etapa" empty={!funnel.some((f) => f.qtd)}>
          <BarChart data={funnel} layout="vertical" margin={{ left: 20 }}>
            <CartesianGrid {...grid} horizontal={false} />
            <XAxis {...axis} type="number" allowDecimals={false} />
            <YAxis {...axis} type="category" dataKey="etapa" width={140} />
            <Tooltip {...tip} formatter={(v, n) => (n === 'Valor' ? money(Number(v)) : v)} />
            <Bar dataKey="qtd" name="Negócios" fill={c.accent} radius={[0, 5, 5, 0]} maxBarSize={26} />
          </BarChart>
        </ChartCard>
        <ChartCard title="Origem dos negócios por canal" empty={!byChannel.length}>
          <BarChart data={byChannel}>
            <CartesianGrid {...grid} vertical={false} />
            <XAxis {...axis} dataKey="canal" />
            <YAxis {...axis} allowDecimals={false} width={40} />
            <Tooltip {...tip} />
            <Bar dataKey="novos" name="Novos" fill={c.accent} radius={[5, 5, 0, 0]} maxBarSize={44} />
            <Bar dataKey="vendas" name="Vendas" fill={c.ok} radius={[5, 5, 0, 0]} maxBarSize={44} />
          </BarChart>
        </ChartCard>
        <ChartCard title="Motivos de perda" empty={!lossReasons.length}>
          <BarChart data={lossReasons} layout="vertical" margin={{ left: 20 }}>
            <CartesianGrid {...grid} horizontal={false} />
            <XAxis {...axis} type="number" allowDecimals={false} />
            <YAxis {...axis} type="category" dataKey="motivo" width={150} />
            <Tooltip {...tip} />
            <Bar dataKey="qtd" name="Perdidos" fill={c.bad} radius={[0, 5, 5, 0]} maxBarSize={26} />
          </BarChart>
        </ChartCard>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-pad" style={{ paddingBottom: 0 }}>
          <h3 className="section-title">{user.role === 'gestor' ? 'Ranking da equipe' : 'Seu desempenho'}</h3>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Pessoa</th>
                <th>Vendas</th>
                <th>Valor vendido</th>
                <th>Conversão</th>
                <th>Carteira aberta</th>
              </tr>
            </thead>
            <tbody>
              {ranking.map((r, i) => (
                <tr key={r.u.id}>
                  <td>{i + 1}</td>
                  <td>
                    <b>{r.u.name}</b>
                  </td>
                  <td>{r.qtd}</td>
                  <td>{money(r.valor)}</td>
                  <td>{r.conv === null ? '—' : `${r.conv.toFixed(0)}%`}</td>
                  <td>
                    {money(r.carteira)} <span className="muted small">({r.abertos})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="card kpi">
      <div className="label">
        <i style={color ? { background: color } : undefined} />
        {label}
      </div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

function ChartCard({ title, children, empty }: { title: string; children: ReactElement; empty?: boolean }) {
  return (
    <div className="card card-pad">
      <h3 className="section-title">{title}</h3>
      {empty ? (
        <div className="empty">Sem dados no período.</div>
      ) : (
        <div style={{ width: '100%', height: 240 }}>
          <ResponsiveContainer>{children}</ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
