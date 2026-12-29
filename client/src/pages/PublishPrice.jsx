// Partager un prix : médicament, pharmacie/ville/quartier, prix, disponibilité, type, preuve, date
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, formatPrice } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { Field, Loading } from '../components/ui.jsx';
import { GeoFields, MedicinePicker, usePharmacies } from '../components/fields.jsx';

export default function PublishPrice() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [ready, setReady] = useState(false);

  const [medicineId, setMedicineId] = useState(params.get('medicineId') ? Number(params.get('medicineId')) : null);
  const [medicine, setMedicine] = useState(null);
  const [regionId, setRegionId] = useState(null);
  const [cityId, setCityId] = useState(null);
  const [neighborhoodId, setNeighborhoodId] = useState(null);
  const [pharmacyId, setPharmacyId] = useState(params.get('pharmacyId') ? Number(params.get('pharmacyId')) : null);
  const [price, setPrice] = useState('');
  const [availability, setAvailability] = useState('AVAILABLE');
  const [priceType, setPriceType] = useState('REGULAR');
  const [observedAt, setObservedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [packageQuantity, setPackageQuantity] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [proofType, setProofType] = useState('RECEIPT');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [similar, setSimilar] = useState([]);
  const [checkedSimilar, setCheckedSimilar] = useState(false);
  const [newPharmacyName, setNewPharmacyName] = useState('');
  const [newPharmacyAddress, setNewPharmacyAddress] = useState('');

  const pharmacies = usePharmacies(cityId);

  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    if (medicineId) api.get(`/medicines/${medicineId}`).then((d) => setMedicine(d.medicine)).catch(() => {});
  }, [medicineId]);

  useEffect(() => {
    if (pharmacyId && pharmacies.length && !pharmacies.find((p) => Number(p.id) === Number(pharmacyId))) {
      // pharmacie pré-sélectionnée depuis sa fiche : la conserver même si la ville n'est pas encore choisie
    }
  }, [pharmacies, pharmacyId]);

  async function checkSimilar() {
    if (!medicineId || !pharmacyId) { setError('Choisissez d\'abord un médicament et une pharmacie.'); return; }
    try {
      const d = await api.get(`/medicines/${medicineId}/similar?pharmacyId=${pharmacyId}&observedAt=${encodeURIComponent(`${observedAt} 12:00:00`)}`);
      setSimilar(d.similar || []);
      setCheckedSimilar(true);
      if (d.hint) showToast(d.hint);
    } catch (e) { setError(e.message); }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!user) { navigate('/connexion'); return; }
    if (!medicineId) return setError('Choisissez un médicament.');
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) return setError('Le prix doit être supérieur à 0 (XAF).');
    if (!observedAt) return setError("La date d'observation est obligatoire.");

    setBusy(true);
    try {
      let targetPharmacyId = pharmacyId;
      if (!targetPharmacyId) {
        if (!newPharmacyName.trim()) return setError('Choisissez une pharmacie ou saisissez le nom d\'une nouvelle pharmacie (elle sera créée en attente de vérification).');
        if (!cityId) return setError('Choisissez la ville de la nouvelle pharmacie.');
        const created = await api.post('/pharmacies', { name: newPharmacyName.trim(), address: newPharmacyAddress.trim() || null, cityId, neighborhoodId });
        targetPharmacyId = created.id;
      }

      const fd = new FormData();
      fd.append('medicineId', String(medicineId));
      fd.append('pharmacyId', String(targetPharmacyId));
      fd.append('price', String(priceNum));
      fd.append('availability', availability);
      fd.append('priceType', priceType);
      fd.append('observedAt', observedAt.includes('T') ? observedAt : `${observedAt} 12:00:00`);
      if (packageQuantity) fd.append('packageQuantity', packageQuantity);
      if (proofFile) { fd.append('proof', proofFile); fd.append('proofType', proofType); }

      const res = await api.postForm('/prices', fd);
      showToast(
        res.duplicateWarning
          ? `${res.duplicateWarning} Votre nouvelle observation a été publiée (Trust Score : ${res.priceReport.trustScore}/100).`
          : `Prix publié : ${formatPrice(priceNum)} — Trust Score ${res.priceReport.trustScore}/100.`,
        'success'
      );
      navigate(`/medicaments/${medicineId}`);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  if (!ready) return <div className="container"><Loading /></div>;

  if (!user) {
    return (
      <div className="container">
        <div className="page-head"><h1>Partager un prix</h1></div>
        <div className="card center">
          <p>Créez un compte gratuit ou connectez-vous pour publier un relevé de prix.</p>
          <p className="muted small">Les visiteurs peuvent consulter les prix, mais seuls les membres contribuent. L'auteur ne peut jamais confirmer son propre relevé.</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link className="btn primary" to="/inscription">Créer un compte</Link>
            <Link className="btn outline" to="/connexion">Se connecter</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">Accueil</Link> › Partager un prix</div>
        <h1>+ Partager un prix</h1>
        <p className="muted">Indiquez le prix observé en pharmacie. Un relevé similaire existant ne bloque pas une nouvelle observation valide.</p>
      </div>

      <form className="card" onSubmit={submit}>
        <MedicinePicker value={medicineId} onChange={setMedicineId} />
        {medicine && <div className="help">Produit : {medicine.commercialName} {medicine.dosage ? `${medicine.dosage} ${medicine.dosageUnit || ''}` : ''} — {medicine.pharmaceuticalForm || ''} {medicine.packageQuantity ? `boîte de ${medicine.packageQuantity}` : ''}</div>}

        <Field label="Prix observé (XAF / FCFA)" required help="Le prix doit être supérieur à 0. Devise : XAF.">
          <input type="number" min="1" step="1" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Ex. 750" required />
        </Field>

        <div className="field-row">
          <Field label="Type de prix" required>
            <select value={priceType} onChange={(e) => setPriceType(e.target.value)}>
              <option value="REGULAR">Prix normal</option>
              <option value="PROMOTIONAL">Prix promotionnel</option>
              <option value="UNKNOWN">Je ne sais pas</option>
            </select>
          </Field>
          <Field label="Disponibilité" required>
            <select value={availability} onChange={(e) => setAvailability(e.target.value)}>
              <option value="AVAILABLE">Disponible</option>
              <option value="UNAVAILABLE">Indisponible</option>
              <option value="UNKNOWN">Inconnue</option>
            </select>
          </Field>
        </div>

        <Field label="Date d'observation" required>
          <input type="date" value={observedAt} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setObservedAt(e.target.value)} required />
        </Field>

        <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId}
          onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) { setCityId(v.cityId); setPharmacyId(null); } if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); }} />

        <Field label="Pharmacie" required help="Choisissez dans la liste de la ville, ou ajoutez-en une nouvelle ci-dessous.">
          <select value={pharmacyId || ''} onChange={(e) => setPharmacyId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">— Choisir une pharmacie —</option>
            {pharmacies.map((p) => <option key={p.id} value={p.id}>{p.name} {p.verificationStatus === 'VERIFIED' ? '(vérifiée)' : ''}</option>)}
          </select>
        </Field>

        {!pharmacyId && (
          <div className="card" style={{ background: 'var(--green-soft)' }}>
            <strong>Pharmacie absente de la liste ?</strong>
            <Field label="Nom de la nouvelle pharmacie">
              <input value={newPharmacyName} onChange={(e) => setNewPharmacyName(e.target.value)} placeholder="Ex. Pharmacie du Centre" />
            </Field>
            <Field label="Adresse (facultatif)">
              <input value={newPharmacyAddress} onChange={(e) => setNewPharmacyAddress(e.target.value)} />
            </Field>
            <p className="help">Elle sera créée avec le statut « vérification en cours », jamais vérifiée automatiquement.</p>
          </div>
        )}

        <Field label="Conditionnement observé (facultatif)" help="Laissez vide si identique à la fiche médicament. Un conditionnement différent est un produit différent.">
          <input type="number" min="1" step="1" value={packageQuantity} onChange={(e) => setPackageQuantity(e.target.value)} placeholder={medicine?.packageQuantity ? `Fiche : ${medicine.packageQuantity}` : 'Ex. 10'} />
        </Field>

        <Field label="Preuve (facultatif)" help="Reçu clair (meilleur), photo d'étiquette ou du produit. JPG/PNG/WebP, 5 Mo max. Une photo ne garantit pas l'authenticité.">
          <select value={proofType} onChange={(e) => setProofType(e.target.value)} style={{ marginBottom: 8 }}>
            <option value="RECEIPT">Reçu</option>
            <option value="PRICE_TAG">Étiquette de prix</option>
            <option value="PRODUCT_PACKAGE">Photo du produit</option>
            <option value="OTHER">Autre</option>
          </select>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} aria-label="Photo de preuve" />
        </Field>

        {similar.length > 0 && (
          <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderRadius: 10, textAlign: 'left', marginTop: 12 }}>
            <strong>Un relevé similaire existe déjà.</strong> Voulez-vous ajouter une nouvelle observation ?
            <ul>{similar.map((s) => <li key={s.id}>{s.observedAt ? new Date(s.observedAt).toLocaleDateString('fr-FR') : ''} — {formatPrice(s.price)} ({s.status})</li>)}</ul>
            Vous pouvez continuer : une nouvelle observation à une autre date peut être valide.
          </div>
        )}

        {error && <div className="error-text" role="alert">{error}</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
          <button type="button" className="btn ghost" onClick={checkSimilar}>Vérifier les doublons</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Publication…' : 'Publier le relevé'}</button>
        </div>
        <p className="help mt">En publiant, vous attestez avoir observé ce prix à la date indiquée. Le Trust Score sera calculé (fraîcheur, preuve, fiabilité, cohérence) et la communauté pourra confirmer.</p>
      </form>
    </div>
  );
}
