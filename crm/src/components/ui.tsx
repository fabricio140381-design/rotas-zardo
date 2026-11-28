import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { initials } from '../utils';

export function Modal(props: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; actions?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal ${props.wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{props.title}</h2>
          {props.actions}
          <button className="icon-btn" onClick={props.onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer && <div className="modal-foot">{props.footer}</div>}
      </div>
    </div>
  );
}

/** Tom estável por nome: cada pessoa ganha sempre a mesma cor. */
function hueOf(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hues = [18, 32, 148, 175, 205, 228, 262, 330];
  return hues[h % hues.length]!;
}

export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" title={name} style={{ ['--h' as string]: hueOf(name) }}>
      {initials(name)}
    </span>
  );
}

/** Marca da Zardo: uma esquadria (caixilho com travessa e montante). */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="currentColor" opacity="0.14" />
      <rect x="8" y="6.5" width="16" height="19" rx="1.8" stroke="currentColor" strokeWidth="2.2" />
      <path d="M16 6.5v19M8 14.5h16" stroke="currentColor" strokeWidth="1.8" />
      <path d="M10.5 17.5l3.5-3.5M18.5 11l2.5-2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

let toastSetter: ((m: string | null) => void) | null = null;
export function toast(msg: string) {
  toastSetter?.(msg);
}
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => {
      toastSetter = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? <div className="toast">{msg}</div> : null;
}

/** Campo de tags: digite e Enter para adicionar. */
export function TagInput({ value, onChange, suggestions = [] }: { value: string[]; onChange: (v: string[]) => void; suggestions?: string[] }) {
  const [text, setText] = useState('');
  const add = (t: string) => {
    const v = t.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setText('');
  };
  return (
    <div>
      <div className="row wrap" style={{ marginBottom: value.length ? 6 : 0 }}>
        {value.map((t) => (
          <span key={t} className="chip blue">
            {t}
            <button className="icon-btn" style={{ padding: 0 }} onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remover ${t}`}>
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
      <input
        className="input"
        list="tag-suggestions"
        placeholder="Adicionar etiqueta e Enter"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(text);
          }
        }}
        onBlur={() => text && add(text)}
      />
      <datalist id="tag-suggestions">
        {suggestions.filter((s) => !value.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

/**
 * Confirmação dentro da página (no lugar de window.confirm, que alguns
 * visualizadores bloqueiam). Uso: if (await confirmDialog('Excluir?')) ...
 */
type ConfirmReq = { msg: string; ok: string; resolve: (v: boolean) => void };
let confirmSetter: ((r: ConfirmReq | null) => void) | null = null;
export function confirmDialog(msg: string, ok = 'Confirmar'): Promise<boolean> {
  return new Promise((resolve) => {
    if (!confirmSetter) return resolve(window.confirm(msg));
    confirmSetter({ msg, ok, resolve });
  });
}
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmReq | null>(null);
  useEffect(() => {
    confirmSetter = setReq;
    return () => {
      confirmSetter = null;
    };
  }, []);
  if (!req) return null;
  const done = (v: boolean) => {
    req.resolve(v);
    setReq(null);
  };
  return (
    <Modal
      title="Confirmar"
      onClose={() => done(false)}
      footer={
        <>
          <button className="btn" onClick={() => done(false)}>
            Cancelar
          </button>
          <button className="btn bad" autoFocus onClick={() => done(true)}>
            {req.ok}
          </button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{req.msg}</p>
    </Modal>
  );
}
