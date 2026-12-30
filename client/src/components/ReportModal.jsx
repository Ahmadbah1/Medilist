// Boîte de dialogue de signalement (/posts, /comments, /prices, /users, /pharmacies)
import { useState } from 'react';
import { api, REASON_LABELS } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useNavigate } from 'react-router-dom';
import { Modal, Field } from './ui.jsx';

export default function ReportModal({ targetType, targetId, onClose }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [reason, setReason] = useState('FALSE_PRICE');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!user) { navigate('/connexion'); return; }
    setBusy(true);
    setError('');
    try {
      await api.post('/reports', { targetType, targetId, reason, description });
      onClose?.();
      alert('Signalement envoyé. Il sera examiné par la modération. Il ne modifie pas automatiquement le Trust Score.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Signaler" onClose={onClose}>
      <p className="muted small">Un signalement ne constitue pas une preuve automatique. Il est examiné par la modération.</p>
      <Field label="Motif">
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {Object.entries(REASON_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="Description (facultatif)">
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      </Field>
      {error && <div className="error-text">{error}</div>}
      <button className="btn danger block" onClick={submit} disabled={busy}>Envoyer le signalement</button>
    </Modal>
  );
}
