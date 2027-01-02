// Boîte de dialogue de signalement (/posts, /comments, /prices, /users, /pharmacies)
import { useState } from 'react';
import { api, reasonEntries } from '../api.js';
import { useLang } from '../i18n.jsx';
import { useAuth } from '../AuthContext.jsx';
import { useNavigate } from 'react-router-dom';
import { Modal, Field } from './ui.jsx';

export default function ReportModal({ targetType, targetId, onClose }) {
  const { t } = useLang();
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
      alert(t('reportSentMsg'));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t('reportTitle')} onClose={onClose}>
      <p className="muted small">{t('reportInfo')}</p>
      <Field label={t('reasonLbl')}>
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {reasonEntries().map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label={t('descriptionOptional')}>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      </Field>
      {error && <div className="error-text">{error}</div>}
      <button className="btn danger block" onClick={submit} disabled={busy}>{t('sendReport')}</button>
    </Modal>
  );
}
