// Internationalisation FR/EN — dictionnaire des textes de l'interface principale
// (en-tête, accueil, authentification, annuaire, carte). L'anglais est rédigé
// dans un registre académique et formel, adapté à un service de santé publique.
// Le choix est mémorisé sur l'appareil (localStorage) ; défaut : français.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const TRANSLATIONS = {
  fr: {
    tagline: 'Initiative citoyenne pour un avenir radieux',
    searchMedicine: 'Quel médicament recherchez-vous ?',
    search: 'RECHERCHER',
    sharePrice: '+ Partager un prix',
    map: 'Carte',
    installApp: 'Installer',
    signIn: 'Connexion',
    signUp: 'Inscription',
    signInBtn: 'Se connecter',
    signingIn: 'Connexion…',
    createFreeAccount: 'Créer un compte gratuit',
    createAccount: 'Créer mon compte',
    creatingAccount: 'Création…',
    password: 'Mot de passe',
    forgotPasswordLink: 'Mot de passe oublié ?',
    noAccountYet: 'Pas encore de compte ?',
    alreadyMember: 'Déjà membre ?',
    notifications: 'Notifications',
    profile: 'Profil',
    connexion: 'Connexion',
    home: 'Accueil',
    searchNav: 'Rechercher',
    publish: 'Publier',
    community: 'Communauté',
    demoStrong: 'DONNÉE DE DÉMONSTRATION',
    demoText: '— prix, pharmacies et utilisateurs fictifs. Aucune donnée réelle.',
    disclaimer: 'Les prix affichés sont des informations communautaires. Vérifiez toujours auprès de la pharmacie ou d’un professionnel de santé. MediList n’est ni une pharmacie en ligne, ni un service de diagnostic, de prescription ou de recommandation médicale personnalisée.',
    footerTagline2: 'Trouver un prix → partager un prix → vérifier l’information → comparer les prix.',
    terms: 'Conditions d’utilisation',
    statMedicines: 'Médicaments référencés',
    statReports: 'Relevés de prix',
    statPharmacies: 'Pharmacies',
    statUsers: 'Utilisateurs',
    recentPrices: 'Prix récents',
    searchEverything: 'Tout rechercher →',
    noRecentPrices: 'Aucun prix récent',
    popularMedicines: 'Médicaments populaires',
    reportsWord: 'relevé(s)',
    recentContributions: 'Contributions récentes',
    noContributions: 'Aucune contribution pour le moment.',
    by: 'par',
    coveredLocalities: 'Localités couvertes',
    pricesWord: 'prix',
    seeAllPharmacies: 'Voir toutes les pharmacies →',
    loginTitle: 'Connexion',
    loginSubtitle: 'Retrouvez vos prix, contributions et notifications.',
    identifier: 'E-mail ou nom d’utilisateur',
    forgotTitle: 'Mot de passe oublié',
    registerTitle: 'Créer un compte',
    registerSubtitle: 'Gratuit. Publiez des prix, confirmez ceux des autres, suivez des médicaments et recevez des notifications.',
    googleRegister: 'Créer mon compte avec Google',
    pharmaciesTitle: 'Pharmacies au Cameroun',
    pharmaciesSubtitle: 'Annuaire communautaire : Région → Localité → Quartier → Pharmacie. La vérification d’une pharmacie est indépendante du Trust Score de ses prix. Aucun classement payant.',
    listView: '📋 Liste',
    mapView: '🗺️ Carte',
    verifiedOnly: 'Pharmacies vérifiées uniquement',
    aroundMe: '📍 Autour de moi (GPS)',
    mapTitle: '🗺 Carte des pharmacies',
    mapSubtitle: 'Toutes les pharmacies géolocalisées du Cameroun sur une seule carte. Cliquez un marqueur ou une pharmacie de la liste pour ouvrir sa fiche et lancer l’itinéraire.',
    searchMapPlaceholder: 'Rechercher une pharmacie, une localité, un quartier…',
    locateMe: '📍 Me géolocaliser',
    viewList: '📋 Voir la liste'
  },
  en: {
    tagline: 'A citizen-led initiative for a radiant future',
    searchMedicine: 'Which medicine are you looking for?',
    search: 'SEARCH',
    sharePrice: '+ Share a price',
    map: 'Map',
    installApp: 'Install',
    signIn: 'Sign in',
    signUp: 'Register',
    signInBtn: 'Sign in',
    signingIn: 'Signing in…',
    createFreeAccount: 'Create a free account',
    createAccount: 'Create my account',
    creatingAccount: 'Creating account…',
    password: 'Password',
    forgotPasswordLink: 'Forgot your password?',
    noAccountYet: 'Do you not yet have an account?',
    alreadyMember: 'Already a member?',
    notifications: 'Notifications',
    profile: 'Profile',
    connexion: 'Sign in',
    home: 'Home',
    searchNav: 'Search',
    publish: 'Publish',
    community: 'Community',
    demoStrong: 'DEMONSTRATION DATA',
    demoText: '— prices, pharmacies and users are fictitious. No real data is shown.',
    disclaimer: 'The prices displayed consist of community-reported information. Please always verify them with the pharmacy or a healthcare professional. MediList is neither an online pharmacy nor a diagnostic, prescribing or personalised medical advice service.',
    footerTagline2: 'Find a price → share a price → verify the information → compare prices.',
    terms: 'Terms of Use',
    statMedicines: 'Medicines referenced',
    statReports: 'Price reports',
    statPharmacies: 'Pharmacies',
    statUsers: 'Users',
    recentPrices: 'Recent prices',
    searchEverything: 'Search everything →',
    noRecentPrices: 'No recent prices',
    popularMedicines: 'Popular medicines',
    reportsWord: 'report(s)',
    recentContributions: 'Recent contributions',
    noContributions: 'No contributions yet.',
    by: 'by',
    coveredLocalities: 'Covered localities',
    pricesWord: 'prices',
    seeAllPharmacies: 'View all pharmacies →',
    loginTitle: 'Sign in',
    loginSubtitle: 'Retrieve your prices, contributions and notifications.',
    identifier: 'E-mail address or username',
    forgotTitle: 'Forgot password',
    registerTitle: 'Create an account',
    registerSubtitle: 'Free of charge. Publish prices, confirm those of others, follow medicines and receive notifications.',
    googleRegister: 'Create my account with Google',
    pharmaciesTitle: 'Pharmacies in Cameroon',
    pharmaciesSubtitle: 'A community directory: Region → Locality → Neighbourhood → Pharmacy. Pharmacy verification is independent of the Trust Score of its prices. No ranking may be purchased.',
    listView: '📋 List',
    mapView: '🗺️ Map',
    verifiedOnly: 'Verified pharmacies only',
    aroundMe: '📍 Near me (GPS)',
    mapTitle: '🗺 Pharmacy map',
    mapSubtitle: 'All geolocated pharmacies in Cameroon on a single map. Select a marker or a pharmacy in the list to open its profile and obtain directions.',
    searchMapPlaceholder: 'Search for a pharmacy, a locality, a neighbourhood…',
    locateMe: '📍 Locate me',
    viewList: '📋 View the list'
  }
};

const LangCtx = createContext({ lang: 'fr', setLang: () => {}, toggle: () => {}, t: (k) => k });

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem('ml-lang');
      if (saved === 'en' || saved === 'fr') return saved;
    } catch { /* stockage indisponible */ }
    return 'fr';
  });

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
    try { localStorage.setItem('ml-lang', lang); } catch { /* ignore */ }
  }, [lang]);

  const setLang = useCallback((l) => setLangState(l === 'en' ? 'en' : 'fr'), []);
  const toggle = useCallback(() => setLangState((l) => (l === 'fr' ? 'en' : 'fr')), []);
  const t = useCallback((key) => TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.fr[key] ?? key, [lang]);

  return <LangCtx.Provider value={{ lang, setLang, toggle, t }}>{children}</LangCtx.Provider>;
}

export function useLang() {
  return useContext(LangCtx);
}
