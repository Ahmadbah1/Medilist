// Routes MediList
import { Routes, Route, Link } from 'react-router-dom';
import Home from './pages/Home.jsx';
import Search from './pages/Search.jsx';
import MedicineDetail from './pages/MedicineDetail.jsx';
import Pharmacies from './pages/Pharmacies.jsx';
import PharmacyDetail from './pages/PharmacyDetail.jsx';
import MapPage from './pages/MapPage.jsx';
import PublishPrice from './pages/PublishPrice.jsx';
import PriceDetail from './pages/PriceDetail.jsx';
import Community from './pages/Community.jsx';
import PostDetail from './pages/PostDetail.jsx';
import { Login, Register, ForgotPassword, ResetPassword, VerifyEmail } from './pages/Auth.jsx';
import Profile, { PublicProfile } from './pages/Profile.jsx';
import Notifications from './pages/Notifications.jsx';
import PharmacySpace from './pages/PharmacySpace.jsx';
import Moderation from './pages/Moderation.jsx';
import Admin from './pages/Admin.jsx';
import Conditions from './pages/Conditions.jsx';
import { EmptyState } from './components/ui.jsx';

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
  );
}
