// Partage : WhatsApp (lien pré-rempli), copie du lien, partage natif mobile.
// Le texte est construit par la page (données fraîches : nom + meilleur prix).
import { useState } from 'react';
import { useLang } from '../i18n.jsx';
import { useToast } from '../AuthContext.jsx';

export default function ShareButtons({ text, compact = false }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const url = typeof window !== 'undefined' ? window.location.href : '';
  const waUrl = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
  const canNative = typeof navigator !== 'undefined' && 'share' in navigator;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast(t('linkCopied'), 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(t('copyLinkFailed'), 'error');
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: 'MediList', text, url });
    } catch {
      /* partage annulé par l'utilisateur : rien à faire */
    }
  }

  return (
    <span className="share-row">
      <a
        className="btn small share-whatsapp"
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('shareWhatsApp')}
        title={t('shareWhatsApp')}
      >
        💬{compact ? null : ` ${t('shareWhatsApp')}`}
      </a>
      <button type="button" className="btn ghost small" onClick={copyLink} aria-label={t('copyLink')} title={t('copyLink')}>
        {copied ? '✓' : '🔗'}{compact ? null : ` ${t('copyLink')}`}
      </button>
      {canNative && (
        <button type="button" className="btn ghost small" onClick={nativeShare} aria-label={t('shareNative')} title={t('shareNative')}>
          ↗{compact ? null : ` ${t('shareNative')}`}
        </button>
      )}
    </span>
  );
}
