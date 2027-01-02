// Conditions d'utilisation et confidentialité — version courte et lisible,
// affichée depuis le pied de page et liée à la case de consentement à l'inscription.
import { Link } from 'react-router-dom';
import { useLang } from '../i18n.jsx';

export default function Conditions() {
  const { t } = useLang();
  return (
    <div className="container" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">{t('home')}</Link> › {t('termsCrumb')}</div>
        <h1>{t('termsTitle')}</h1>
        <p className="muted">{t('termsIntro')}</p>
      </div>

      <div className="card">
        <h2>{t('condH1')}</h2>
        <p>
          {t('condP1a')} <strong>{t('condP1b')}</strong>{t('condP1c')}
        </p>

        <h2 className="mt">{t('condH2')}</h2>
        <p>
          {t('condP2a')} <strong>{t('condP2b')}</strong> {t('condP2c')}
        </p>

        <h2 className="mt">{t('condH3')}</h2>
        <p>
          {t('condP3')}
        </p>

        <h2 className="mt">{t('condH4')}</h2>
        <p>
          {t('condP4a')} <em>Trust Score</em> {t('condP4c')}
        </p>

        <h2 className="mt">{t('condH5')}</h2>
        <p>
          {t('condP5')}
        </p>

        <h2 className="mt">{t('condH6')}</h2>
        <p>
          {t('condP6a')} <strong>{t('condP6b')}</strong>{t('condP6c')} <strong>{t('condP6d')}</strong>{t('condP6e')} <strong>{t('condP6f')}</strong>{t('condP6g')}
        </p>

        <h2 className="mt">{t('condH7')}</h2>
        <p>
          {t('condP7')}
        </p>

        <h2 className="mt">{t('condH8')}</h2>
        <p>
          {t('condP8a')} <Link to="/communaute">{t('community')}</Link> {t('condP8b')}
        </p>
      </div>
    </div>
  );
}
