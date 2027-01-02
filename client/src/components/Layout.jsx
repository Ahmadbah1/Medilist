// Mise en page : en-tête, navigation, bandeaux, pied de page, toast
import { useEffect, useState, useCallback } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../AuthContext.jsx';
import { api, formatNumber } from '../api.js';
import { Avatar } from './ui.jsx';
import { useLang } from '../i18n.jsx';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const { lang, toggle: toggleLang, t } = useLang();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [meta, setMeta] = useState(null);
  const [unread, setUnread] = useState(0);
  const [q, setQ] = useState('');
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('ml-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch { /* stockage indisponible */ }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const onBeforeInstall = (e) => { e.preventDefault(); setInstallPrompt(e); };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function promptInstall() {
    if (!installPrompt) return;
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch { /* ignore */ }
    setInstallPrompt(null);
  }

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('ml-theme', theme); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    api.get('/meta').then(setMeta).catch(() => {});
  }, []);

  const loadUnread = useCallback(() => {
    if (!user) { setUnread(0); return; }
    api.get('/notifications/unread-count').then((d) => setUnread(d.unread)).catch(() => {});
  }, [user]);

  useEffect(() => { loadUnread(); }, [loadUnread]);

  function submitSearch(e) {
    e.preventDefault();
    if (q.trim()) navigate(`/rechercher?q=${encodeURIComponent(q.trim())}`);
  }

  async function doLogout() {
    await logout();
    navigate('/');
  }

  return (
    <>
      {meta?.demoMode && (
        <div className="notice demo">
          <strong>{t('demoStrong')}</strong> {t('demoText')}
        </div>
      )}
      <header className="app-header">
        <div className="bar">
          <form className="header-search" onSubmit={submitSearch} role="search">
            <input
              type="search"
              placeholder={t('searchMedicine')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label={t('searchMedicine')}
            />
          </form>
          <Link to="/" className="brand" aria-label="MediList — accueil">
            <img className="brand-logo" src="/logo-mark.png" alt="Logo MediList" width="40" height="40" />
            <span>
              MediList
              <small>{t('tagline')}</small>
            </span>
          </Link>
          <div className="header-actions">
            {installPrompt && (
              <button
                type="button"
                className="btn ghost small"
                onClick={promptInstall}
                title={t('installApp')}
                aria-label={t('installApp')}
              >
                📲 <span className="lang-code">{t('installApp')}</span>
              </button>
            )}
            <button
              type="button"
              className="icon-btn theme-toggle"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre (nuit)'}
              title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
            <button
              type="button"
              className="btn ghost small"
              onClick={toggleLang}
              aria-label={lang === 'fr' ? 'Switch to English' : 'Passer en français'}
              title={lang === 'fr' ? 'English version' : 'Version française'}
            >
              🌐 <span className="lang-code">{lang === 'fr' ? 'EN' : 'FR'}</span>
            </button>
            <Link to="/carte" className="btn ghost small desktop-only">{t('map')}</Link>
            <Link to="/publier" className="btn primary small desktop-only">{t('sharePrice')}</Link>
            {user ? (
              <>
                <Link to="/notifications" className="icon-btn" aria-label="Notifications" style={{ position: 'relative' }}>
                  🔔{unread > 0 && <span className="badge-count">{formatNumber(unread)}</span>}
                </Link>
                <Link to="/profil" aria-label="Mon profil"><Avatar user={user} /></Link>
              </>
            ) : (
              <>
                <Link to="/connexion" className="btn ghost small">{t('signIn')}</Link>
                <Link to="/inscription" className="btn outline small">{t('signUp')}</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>{children}</main>

      <div className="notice disclaimer">
        {t('disclaimer')}
      </div>

      <footer className="footer">
        <div className="container">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <strong><img className="footer-logo" src="/logo-mark.png" alt="" width="26" height="26" /> MediList</strong>
              <div>{t('tagline')}</div>
              <div>{t('footerTagline2')}</div>
            </div>
            <div>
              <div><Link to="/">{t('home')}</Link> · <Link to="/rechercher">{t('searchNav')}</Link> · <Link to="/communaute">{t('community')}</Link></div>
              <div><Link to="/publier">{t('sharePrice')}</Link> · <Link to="/pharmacies">Pharmacies</Link> · <Link to="/carte">{t('map')}</Link></div>
              <div><Link to="/conditions">{t('terms')}</Link></div>
              {user && <div><Link to="/profil">{t('profile')}</Link> · <a href="#logout" onClick={(e) => { e.preventDefault(); doLogout(); }}>Déconnexion</a></div>}
            </div>
          </div>
          <div className="divider" />
          <div>© {new Date().getFullYear()} MediList — données communautaires, trust score indicatif, sans valeur certificative ni médicale.</div>
        </div>
      </footer>

      <nav className="bottom-nav mobile-only">
        <NavLink to="/" end> <span className="ico">🏠</span>{t('home')}</NavLink>
        <NavLink to="/rechercher"><span className="ico">🔎</span>{t('searchNav')}</NavLink>
        <NavLink to="/publier" className="bottom-publish"><span className="ico">＋</span><span>{t('publish')}</span></NavLink>
        <NavLink to="/carte">{t('map')}</NavLink>
        <NavLink to={user ? '/profil' : '/connexion'}><span className="ico">👤</span>{user ? t('profile') : t('connexion')}</NavLink>
      </nav>

      {toast && <div className={`toast ${toast.type}`} role="status">{toast.message}</div>}
    </>
  );
}
