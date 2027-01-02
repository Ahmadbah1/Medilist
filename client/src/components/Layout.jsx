// Mise en page : en-tête, navigation, bandeaux, pied de page, toast
import { useEffect, useState, useCallback } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../AuthContext.jsx';
import { api, formatNumber } from '../api.js';
import { Avatar } from './ui.jsx';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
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
          <strong>DONNÉE DE DÉMONSTRATION</strong> — prix, pharmacies et utilisateurs fictifs. Aucune donnée réelle.
        </div>
      )}
      <header className="app-header">
        <div className="bar">
          <form className="header-search" onSubmit={submitSearch} role="search">
            <input
              type="search"
              placeholder="Quel médicament recherchez-vous ?"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Rechercher un médicament"
            />
          </form>
          <Link to="/" className="brand" aria-label="MediList — accueil">
            <img className="brand-logo" src="/logo-mark.png" alt="Logo MediList" width="40" height="40" />
            <span>
              MediList
              <small>Initiative citoyenne pour un avenir radieux</small>
            </span>
          </Link>
          <div className="header-actions">
            <button
              type="button"
              className="icon-btn theme-toggle"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre (nuit)'}
              title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
            <Link to="/carte" className="btn ghost small desktop-only">🗺 Carte</Link>
            <Link to="/publier" className="btn primary small desktop-only">+ Partager un prix</Link>
            {user ? (
              <>
                <Link to="/notifications" className="icon-btn" aria-label="Notifications" style={{ position: 'relative' }}>
                  🔔{unread > 0 && <span className="badge-count">{formatNumber(unread)}</span>}
                </Link>
                <Link to="/profil" aria-label="Mon profil"><Avatar user={user} /></Link>
              </>
            ) : (
              <>
                <Link to="/connexion" className="btn ghost small">Connexion</Link>
                <Link to="/inscription" className="btn outline small">Inscription</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>{children}</main>

      <div className="notice disclaimer">
        Les prix affichés sont des <strong>informations communautaires</strong>. Vérifiez toujours auprès de la pharmacie ou d'un
        professionnel de santé. MediList n'est ni une pharmacie en ligne, ni un service de diagnostic, de prescription ou de
        recommandation médicale personnalisée.
      </div>

      <footer className="footer">
        <div className="container">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <strong><img className="footer-logo" src="/logo-mark.png" alt="" width="26" height="26" /> MediList</strong>
              <div>Initiative citoyenne pour un avenir radieux</div>
              <div>Trouver un prix → partager un prix → vérifier l'information → comparer les prix.</div>
            </div>
            <div>
              <div><Link to="/">Accueil</Link> · <Link to="/rechercher">Recherche</Link> · <Link to="/communaute">Communauté</Link></div>
              <div><Link to="/publier">Partager un prix</Link> · <Link to="/pharmacies">Pharmacies</Link> · <Link to="/carte">🗺 Carte</Link></div>
              <div><Link to="/conditions">Conditions d’utilisation</Link></div>
              {user && <div><Link to="/profil">Mon profil</Link> · <a href="#logout" onClick={(e) => { e.preventDefault(); doLogout(); }}>Déconnexion</a></div>}
            </div>
          </div>
          <div className="divider" />
          <div>© {new Date().getFullYear()} MediList — données communautaires, trust score indicatif, sans valeur certificative ni médicale.</div>
        </div>
      </footer>

      <nav className="bottom-nav mobile-only">
        <NavLink to="/" end> <span className="ico">🏠</span>Accueil</NavLink>
        <NavLink to="/rechercher"><span className="ico">🔎</span>Rechercher</NavLink>
        <NavLink to="/publier"><span className="ico">＋</span>Publier</NavLink>
        <NavLink to="/carte"><span className="ico">🗺</span>Carte</NavLink>
        <NavLink to="/communaute"><span className="ico">💬</span>Communauté</NavLink>
        <NavLink to={user ? '/profil' : '/connexion'}><span className="ico">👤</span>{user ? 'Profil' : 'Connexion'}</NavLink>
      </nav>

      {toast && <div className={`toast ${toast.type}`} role="status">{toast.message}</div>}
    </>
  );
}
