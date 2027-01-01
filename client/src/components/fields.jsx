// Champs réutilisables : sélecteurs géographiques + autocomplétion médicament
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Field } from './ui.jsx';

// Région -> Ville -> Quartier (jamais une seule chaîne saisie libre)
export function GeoFields({ regionId, cityId, neighborhoodId, onChange, showRegion = true }) {
  const [regions, setRegions] = useState([]);
  const [cities, setCities] = useState([]);
  const [neighborhoods, setNeighborhoods] = useState([]);

  useEffect(() => { api.get('/geography/regions').then((d) => setRegions(d.regions)).catch(() => {}); }, []);
  useEffect(() => {
    if (!regionId) { setCities([]); return; }
    api.get(`/geography/cities?regionId=${regionId}`).then((d) => setCities(d.cities)).catch(() => {});
  }, [regionId]);
  useEffect(() => {
    if (!cityId) { setNeighborhoods([]); return; }
    api.get(`/geography/neighborhoods?cityId=${cityId}`).then((d) => setNeighborhoods(d.neighborhoods)).catch(() => {});
  }, [cityId]);

  return (
    <>
      {showRegion && (
        <Field label="Région">
          <select value={regionId || ''} onChange={(e) => onChange({ regionId: e.target.value ? Number(e.target.value) : null, cityId: null, neighborhoodId: null })}>
            <option value="">— Choisir —</option>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
      )}
      <div className="field-row">
        <Field label="Ville" required>
          <select value={cityId || ''} onChange={(e) => onChange({ cityId: e.target.value ? Number(e.target.value) : null, neighborhoodId: null })}>
            <option value="">— Choisir —</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Quartier">
          <select value={neighborhoodId || ''} onChange={(e) => onChange({ neighborhoodId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">— Choisir —</option>
            {neighborhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </Field>
      </div>
    </>
  );
}

// Autocomplétion médicament (nom commercial, principe actif, alias — sans accents)
export function MedicinePicker({ value, onChange, label = 'Médicament' }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState('');

  useEffect(() => {
    if (!value) { setSelectedLabel(''); setQ(''); }
  }, [value]);

  async function search(text) {
    setQ(text);
    if (text.trim().length < 2) { setResults([]); return; }
    try {
      const d = await api.get(`/medicines/autocomplete?q=${encodeURIComponent(text.trim())}`);
      setResults(d.suggestions || []);
      setOpen(true);
    } catch { setResults([]); }
  }

  function pick(s) {
    onChange(s.id);
    setSelectedLabel(s.label);
    setQ(s.label);
    setOpen(false);
  }

  return (
    <Field label={label} required help={selectedLabel ? `Sélectionné : ${selectedLabel}` : 'Recherchez par nom, principe actif ou alias (accents ignorés).'}>
      <div style={{ position: 'relative' }}>
        <input
          type="search"
          value={q}
          onChange={(e) => search(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          placeholder="Ex. paracétamol, Doliprane…"
          aria-label={label}
        />
        {open && results.length > 0 && (
          <div className="card" style={{ position: 'absolute', zIndex: 30, left: 0, right: 0, top: '100%', marginTop: 4, maxHeight: 240, overflowY: 'auto', padding: 6 }}>
            {results.map((s) => (
              <button key={s.id} type="button" className="btn ghost block" style={{ justifyContent: 'flex-start', marginBottom: 4 }} onMouseDown={() => pick(s)}>
                💊 {s.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </Field>
  );
}

// Pharmacie : liste filtrable par ville
export function usePharmacies(cityId) {
  const [pharmacies, setPharmacies] = useState([]);
  useEffect(() => {
    const qs = cityId ? `?cityId=${cityId}&limit=100` : '?limit=100';
    api.get(`/pharmacies${qs}`).then((d) => setPharmacies(d.pharmacies)).catch(() => {});
  }, [cityId]);
  return pharmacies;
}

export function medicineTitle(m) {
  if (!m) return '';
  const parts = [m.commercialName];
  if (m.activeIngredient) parts.push(m.activeIngredient);
  if (m.dosage != null) parts.push(`${m.dosage} ${m.dosageUnit || ''}`.trim());
  if (m.pharmaceuticalForm) parts.push(m.pharmaceuticalForm);
  if (m.packageQuantity) parts.push(`boîte de ${m.packageQuantity} ${m.packageUnit || ''}`.trim());
  return parts.join(' — ');
}

// Champ mot de passe avec bouton afficher/masquer (👁️) — utilisé partout où un mot de passe est saisi
export function PasswordInput({ value, onChange, autoComplete, required, minLength, id, name, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-wrap">
      <input
        id={id}
        name={name}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        title={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
      >
        {show ? '🙈' : '👁️'}
      </button>
    </div>
  );
}
