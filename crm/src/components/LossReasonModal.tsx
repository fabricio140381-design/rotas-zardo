import { useState } from 'react';
import { useDb } from '../store';
import { Modal } from './ui';

export function LossReasonModal({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (reason: string) => void }) {
  const db = useDb();
  const [reason, setReason] = useState(db.settings.lossReasons[0] ?? '');
  const [other, setOther] = useState('');
  const final = reason === '__outro' ? other.trim() : reason;
  return (
    <Modal
      title="Por que este negócio foi perdido?"
      onClose={onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button className="btn bad" disabled={!final} onClick={() => onConfirm(final)}>
            Marcar como perdido
          </button>
        </>
      }
    >
      <div className="user-pick" style={{ marginTop: 0 }}>
        {db.settings.lossReasons.map((r) => (
          <label key={r} className="row" style={{ cursor: 'pointer', padding: '4px 0' }}>
            <input type="radio" name="loss" checked={reason === r} onChange={() => setReason(r)} /> {r}
          </label>
        ))}
        <label className="row" style={{ cursor: 'pointer', padding: '4px 0' }}>
          <input type="radio" name="loss" checked={reason === '__outro'} onChange={() => setReason('__outro')} /> Outro motivo
        </label>
        {reason === '__outro' && <input className="input" autoFocus placeholder="Descreva o motivo" value={other} onChange={(e) => setOther(e.target.value)} />}
      </div>
    </Modal>
  );
}
