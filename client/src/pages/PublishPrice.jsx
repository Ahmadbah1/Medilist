// Partager un prix : médicament, pharmacie/ville/quartier, prix, disponibilité, type, preuve, date
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, formatPrice } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { Field, Loading } from '../components/ui.jsx';
import { GeoFields, MedicinePicker, usePharmacies } from '../components/fields.jsx';
import { useLang } from '../i18n.jsx';

export default function PublishPrice() {
  const { t, lang } = useLang();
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
    if (!medicineId || !pharmacyId) { setError(t('chooseMedPharmacyFirst')); return; }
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
    if (!medicineId) return setError(t('chooseMedicineErr'));
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) return setError(t('pricePositiveErr'));
    if (!observedAt) return setError(t('observationDateRequired'));

    setBusy(true);
    try {
      let targetPharmacyId = pharmacyId;
      if (!targetPharmacyId) {
        if (!newPharmacyName.trim()) return setError(t('choosePharmacyOrNewErr'));
        if (!cityId) return setError(t('chooseCityNewPharmacyErr'));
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
          ? `${res.duplicateWarning} ${lang === 'en' ? 'Your new observation has been published' : 'Votre nouvelle observation a été publiée'} (Trust Score : ${res.priceReport.trustScore}/100).`
          : lang === 'en' ? `Price published: ${formatPrice(priceNum)} — Trust Score ${res.priceReport.trustScore}/100.` : `Prix publié : ${formatPrice(priceNum)} — Trust Score ${res.priceReport.trustScore}/100.`,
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
        <div className="page-head"><h1>{t('sharePriceTitle')}</h1></div>
        <div className="card center">
          <p>{t('createAccountOrLoginText')}</p>
          <p className="muted small">{t('visitorsText')}</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link className="btn primary" to="/inscription">{t('createAccountSimple')}</Link>
            <Link className="btn outline" to="/connexion">{t('signInBtn')}</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">{t('home')}</Link> › {t('sharePriceTitle')}</div>
        <h1>{t('sharePricePlus')}</h1>
        <p className="muted">{t('publishIntro')}</p>
      </div>

      <form className="card" onSubmit={submit}>
        <MedicinePicker value={medicineId} onChange={setMedicineId} />
        {medicine && <div className="help">{t('productLbl')} {medicine.commercialName} {medicine.dosage ? `${medicine.dosage} ${medicine.dosageUnit || ''}` : ''} — {medicine.pharmaceuticalForm || ''} {medicine.packageQuantity ? `${lang === 'en' ? 'box of' : 'boîte de'} ${medicine.packageQuantity}` : ''}</div>}

        <Field label={t('observedPriceLbl')} required help={t('observedPriceHelp')}>
          <input type="number" min="1" step="1" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Ex. 750" required />
        </Field>

        <div className="field-row">
          <Field label={t('priceTypeLbl')} required>
            <select value={priceType} onChange={(e) => setPriceType(e.target.value)}>
              <option value="REGULAR">{t('normalPriceOpt')}</option>
              <option value="PROMOTIONAL">{t('promoPrice')}</option>
              <option value="UNKNOWN">{t('iDontKnowOpt')}</option>
            </select>
          </Field>
          <Field label={t('availabilityLbl')} required>
            <select value={availability} onChange={(e) => setAvailability(e.target.value)}>
              <option value="AVAILABLE">{t('availableOpt')}</option>
              <option value="UNAVAILABLE">{t('unavailableOpt')}</option>
              <option value="UNKNOWN">{t('unknownOptF')}</option>
            </select>
          </Field>
        </div>

        <Field label={t('thObservationDate')} required>
          <input type="date" value={observedAt} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setObservedAt(e.target.value)} required />
        </Field>

        <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId}
          onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) { setCityId(v.cityId); setPharmacyId(null); } if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); }} />

        <Field label={t('thPharmacy')} required help={t('pharmacyFieldHelp')}>
          <select value={pharmacyId || ''} onChange={(e) => setPharmacyId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t('choosePharmacyOpt')}</option>
            {pharmacies.map((p) => <option key={p.id} value={p.id}>{p.name} {p.verificationStatus === 'VERIFIED' ? t('verifiedSuffix') : ''}</option>)}
          </select>
        </Field>

        {!pharmacyId && (
          <div className="card" style={{ background: 'var(--green-soft)' }}>
            <strong>{t('newPharmacyMissingTitle')}</strong>
            <Field label={t('newPharmacyNameLbl')}>
              <input value={newPharmacyName} onChange={(e) => setNewPharmacyName(e.target.value)} placeholder={t('newPharmacyNamePlaceholder')} />
            </Field>
            <Field label={t('addressOptionalLbl')}>
              <input value={newPharmacyAddress} onChange={(e) => setNewPharmacyAddress(e.target.value)} />
            </Field>
            <p className="help">{t('newPharmacyHelp')}</p>
          </div>
        )}

        <Field label={t('packagingObservedLbl')} help={t('packagingObservedHelp')}>
          <input type="number" min="1" step="1" value={packageQuantity} onChange={(e) => setPackageQuantity(e.target.value)} placeholder={medicine?.packageQuantity ? `${lang === 'en' ? 'Listing:' : 'Fiche :'} ${medicine.packageQuantity}` : 'Ex. 10'} />
        </Field>

        <Field label={t('proofOptionalLbl')} help={t('proofHelp')}>
          <select value={proofType} onChange={(e) => setProofType(e.target.value)} style={{ marginBottom: 8 }}>
            <option value="RECEIPT">{t('proofReceiptOpt')}</option>
            <option value="PRICE_TAG">{t('proofTagOpt')}</option>
            <option value="PRODUCT_PACKAGE">{t('proofProductOpt')}</option>
            <option value="OTHER">{t('proofOtherOpt')}</option>
          </select>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} aria-label={t('proofPhotoAria')} />
        </Field>

        {similar.length > 0 && (
          <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderRadius: 10, textAlign: 'left', marginTop: 12 }}>
            <strong>{t('similarExistsTitle')}</strong> {t('similarExistsText')}
            <ul>{similar.map((s) => <li key={s.id}>{s.observedAt ? new Date(s.observedAt).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR') : ''} — {formatPrice(s.price)} ({s.status})</li>)}</ul>
            {t('similarContinueText')}
          </div>
        )}

        {error && <div className="error-text" role="alert">{error}</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
          <button type="button" className="btn ghost" onClick={checkSimilar}>{t('checkDuplicatesBtn')}</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? t('publishingWord') : t('publishReportBtn')}</button>
        </div>
        <p className="help mt">{t('attestPublishHelp')}</p>
      </form>
    </div>
  );
}
