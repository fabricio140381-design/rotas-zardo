export function uid(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function money(v: number): string {
  return brl.format(v || 0);
}

export function moneyShort(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `R$ ${(v / 1_000_000).toFixed(1).replace('.', ',')} mi`;
  if (Math.abs(v) >= 1_000) return `R$ ${(v / 1_000).toFixed(1).replace('.', ',')} mil`;
  return money(v);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR');
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

const DAY = 86_400_000;

export function daysBetween(fromIso: string, to: Date | string = new Date()): number {
  const end = typeof to === 'string' ? new Date(to) : to;
  return Math.max(0, Math.floor((end.getTime() - new Date(fromIso).getTime()) / DAY));
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** valor para <input type="datetime-local"> */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

export function fromLocalInput(v: string): string {
  return new Date(v).toISOString();
}

export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function whatsappLink(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits.startsWith('55') ? digits : '55' + digits}`;
}

export type Period = 'mes_atual' | 'mes_passado' | 'ultimos_30' | 'ultimos_90' | 'tudo';

export const PERIOD_LABEL: Record<Period, string> = {
  mes_atual: 'Mês atual',
  mes_passado: 'Mês passado',
  ultimos_30: 'Últimos 30 dias',
  ultimos_90: 'Últimos 90 dias',
  tudo: 'Todo o período',
};

export function periodRange(p: Period, now = new Date()): [Date, Date] {
  const end = new Date(now);
  switch (p) {
    case 'mes_atual':
      return [new Date(now.getFullYear(), now.getMonth(), 1), end];
    case 'mes_passado':
      return [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 1)];
    case 'ultimos_30':
      return [new Date(now.getTime() - 30 * DAY), end];
    case 'ultimos_90':
      return [new Date(now.getTime() - 90 * DAY), end];
    case 'tudo':
      return [new Date(0), end];
  }
}

export function inRange(iso: string | null, [a, b]: [Date, Date]): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= a.getTime() && t < b.getTime();
}

/**
 * Normaliza telefone brasileiro para 55 + DDD + número, com o 9 dos celulares.
 * O WhatsApp às vezes entrega celulares antigos sem o 9 (55 51 8xxx-xxxx).
 */
export function phoneKey(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = d.replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (d.startsWith('55') && d.length === 12) {
    const first = d[4]!;
    if ('6789'.includes(first)) d = d.slice(0, 4) + '9' + d.slice(4);
  }
  return d;
}

export function formatPhone(key: string): string {
  const d = key.replace(/\D/g, '');
  if (d.startsWith('55') && d.length === 13) return `(${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
  if (d.startsWith('55') && d.length === 12) return `(${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`;
  return d ? '+' + d : '';
}
