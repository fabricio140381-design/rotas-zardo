import { useState, type ChangeEvent } from 'react';
import { MessageCircle, Plus, Trash2 } from 'lucide-react';
import { canSeeDeal, currentUser, deleteContact, saveContact, stageById, useDb } from '../store';
import { useNav } from '../nav';
import { money, whatsappLink } from '../utils';
import { confirmDialog, Modal, toast } from './ui';

export function ContactModal({ contactId, onClose }: { contactId: string; onClose: () => void }) {
  const db = useDb();
  const user = currentUser(db)!;
  const nav = useNav();
  const existing = contactId === 'novo' ? undefined : db.contacts.find((c) => c.id === contactId);
  const [form, setForm] = useState({
    name: existing?.name ?? '',
    phone: existing?.phone ?? '',
    email: existing?.email ?? '',
    company: existing?.company ?? '',
    city: existing?.city ?? '',
    notes: existing?.notes ?? '',
  });
  const deals = existing ? db.deals.filter((d) => d.contactId === existing.id && canSeeDeal(user, d)) : [];
  const f = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value }),
  });

  const save = () => {
    if (!form.name.trim()) return;
    saveContact({ ...(existing ? { id: existing.id } : {}), ...form, name: form.name.trim() });
    toast('Contato salvo');
    onClose();
  };

  return (
    <Modal
      title={existing ? existing.name : 'Novo contato'}
      onClose={onClose}
      actions={
        existing && (
          <button
            className="icon-btn"
            aria-label="Excluir contato"
            title="Excluir contato"
            onClick={async () => {
              if (await confirmDialog('Excluir este contato? Os negócios ficam, mas sem contato.', 'Excluir')) {
                deleteContact(existing.id);
                onClose();
              }
            }}
          >
            <Trash2 size={17} />
          </button>
        )
      }
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!form.name.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <form
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          Nome
          <input className="input" autoFocus {...f('name')} />
        </label>
        <div className="grid2">
          <label className="field">
            Telefone / WhatsApp
            <input className="input" {...f('phone')} />
          </label>
          <label className="field">
            E-mail
            <input className="input" type="email" {...f('email')} />
          </label>
          <label className="field">
            Empresa / escritório
            <input className="input" {...f('company')} />
          </label>
          <label className="field">
            Cidade
            <input className="input" {...f('city')} />
          </label>
        </div>
        <label className="field">
          Observações
          <textarea className="input" {...f('notes')} />
        </label>
        <button type="submit" hidden />
      </form>
      {existing && (
        <div style={{ marginTop: 16 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            <h3 className="section-title" style={{ margin: 0 }}>
              Negócios ({deals.length})
            </h3>
            <span className="spacer" />
            {existing.phone && (
              <a className="btn small" href={whatsappLink(existing.phone)} target="_blank" rel="noreferrer">
                <MessageCircle size={14} /> WhatsApp
              </a>
            )}
            <button
              className="btn small"
              onClick={() => {
                onClose();
                nav.newDeal({ contactId: existing.id });
              }}
            >
              <Plus size={14} /> Negócio
            </button>
          </div>
          {deals.length === 0 && <div className="muted small">Nenhum negócio ainda.</div>}
          {deals.map((d) => (
            <button
              key={d.id}
              className="list-item btn ghost"
              style={{ width: '100%', justifyContent: 'space-between', borderRadius: 0 }}
              onClick={() => {
                onClose();
                nav.openDeal(d.id);
              }}
            >
              <span style={{ textAlign: 'left' }}>
                {d.title}
                <div className="small muted">{stageById(db, d.stageId)?.name}</div>
              </span>
              <span className={`chip ${d.status === 'ganho' ? 'ok' : d.status === 'perdido' ? 'bad' : 'blue'}`}>{money(d.value)}</span>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
