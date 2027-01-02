// Routes MediList — pages chargées à la demande (lazy) : le premier affichage
// ne télécharge que l'en-tête et la page courante, pas les 520 Ko complets.
import { lazy, Suspense } from 'react';
import { Routes, Route, Link } from 'react-router-dom';
import { EmptyState, Loading } from './components/ui.jsx';

const Home = lazy(() => import('./pages/Home.jsx'));
const Search = lazy(() => import('./pages/Search.jsx'));
const MedicineDetail = lazy(() => import('./pages/MedicineDetail.jsx'));
const Pharmacies = lazy(() => import('./pages/Pharmacies.jsx'));
const PharmacyDetail = lazy(() => import('./pages/PharmacyDetail.jsx'));
const MapPage = lazy(() => import('./pages/MapPage.jsx'));
const PublishPrice = lazy(() => import('./pages/PublishPrice.jsx'));
const PriceDetail = lazy(() => import('./pages/PriceDetail.jsx'));
const Community = lazy(() => import('./pages/Community.jsx'));
const PostDetail = lazy(() => import('./pages/PostDetail.jsx'));
const Login = lazy(() => import('./pages/Auth.jsx').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Auth.jsx').then((m) => ({ default: m.Register })));
const ForgotPassword = lazy(() => import('./pages/Auth.jsx').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/Auth.jsx').then((m) => ({ default: m.ResetPassword })));
const VerifyEmail = lazy(() => import('./pages/Auth.jsx').then((m) => ({ default: m.VerifyEmail })));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const PublicProfile = lazy(() => import('./pages/Profile.jsx').then((m) => ({ default: m.PublicProfile })));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const PharmacySpace = lazy(() => import('./pages/PharmacySpace.jsx'));
const Moderation = lazy(() => import('./pages/Moderation.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const Conditions = lazy(() => import('./pages/Conditions.jsx'));

function NotFound() {
  return (
    <div className="container">
      <div className="page-head"><h1>Page introuvable</h1></div>
      <EmptyState title="Cette page n'existe pas">
        <Link to="/">Retour à l'accueil</Link> · <Link to="/rechercher">Rechercher un médicament</Link>
      </EmptyState>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<div className="container"><Loading /></div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/rechercher" element={<Search />} />
        <Route path="/medicaments/:id" element={<MedicineDetail />} />
        <Route path="/pharmacies" element={<Pharmacies />} />
        <Route path="/pharmacies/:id" element={<PharmacyDetail />} />
        <Route path="/carte" element={<MapPage />} />
        <Route path="/publier" element={<PublishPrice />} />
        <Route path="/prix/:id" element={<PriceDetail />} />
        <Route path="/communaute" element={<Community />} />
        <Route path="/communaute/nouveau" element={<Community />} />
        <Route path="/publications/:id" element={<PostDetail />} />
        <Route path="/connexion" element={<Login />} />
        <Route path="/inscription" element={<Register />} />
        <Route path="/mot-de-passe-oublie" element={<ForgotPassword />} />
        <Route path="/reinitialiser" element={<ResetPassword />} />
        <Route path="/verifier-email" element={<VerifyEmail />} />
        <Route path="/conditions" element={<Conditions />} />
        <Route path="/profil" element={<Profile />} />
        <Route path="/utilisateurs/:id" element={<PublicProfile />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/espace-pharmacie" element={<PharmacySpace />} />
        <Route path="/moderation" element={<Moderation />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
