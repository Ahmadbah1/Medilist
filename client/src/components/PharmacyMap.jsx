// Carte interactive des pharmacies (Leaflet + OpenStreetMap — gratuit, sans clé API).
// Marqueurs cliquables : fiche, distance, horaires, téléphone, relevés, itinéraire.
// Les pharmacies sans coordonnées GPS sont simplement ignorées sur la carte.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { currentLang } from '../api.js';
import { useLang } from '../i18n.jsx';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const langNow = () => currentLang();
const formatKm = (v) => `${Number(v).toFixed(1).replace('.', langNow() === 'en' ? '.' : ',')} km`;

function badgeFor(p) {
  const en = langNow() === 'en';
  if (p.verificationStatus === 'VERIFIED') return `<span class="badge green">✓ ${en ? 'Verified' : 'Vérifiée'}</span>`;
  if (p.verificationStatus === 'PENDING') return `<span class="badge warn">${en ? 'Verification in progress' : 'Vérification en cours'}</span>`;
  if (p.verificationStatus === 'SUSPENDED') return `<span class="badge danger">${en ? 'Suspended' : 'Suspendue'}</span>`;
  return `<span class="badge">${en ? 'Not verified' : 'Non vérifiée'}</span>`;
}

const TILE_LAYERS = {
  light: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>'
  }
};

const currentTheme = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

export default function PharmacyMap({ pharmacies = [], userCoords = null, height = '70vh', onOpenPharmacy, focusId = null }) {
  const { t } = useLang();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(null);
  const userMarkerRef = useRef(null);
  const tileRef = useRef(null);
  const markersByIdRef = useRef(new Map());

  // Initialisation de la carte (une seule fois)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { scrollWheelZoom: true }).setView([3.9, 11.52], 7);
    const themeName = currentTheme();
    tileRef.current = L.tileLayer(TILE_LAYERS[themeName].url, { maxZoom: 19, attribution: TILE_LAYERS[themeName].attribution }).addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    // La taille du conteneur peut changer juste après le montage (onglet fraîchement ouvert)
    const t = setTimeout(() => map.invalidateSize(), 60);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
      userMarkerRef.current = null;
    };
  }, []);

  // Marqueurs des pharmacies + position de l'utilisateur
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !markersRef.current) return;
    markersRef.current.clearLayers();
    markersByIdRef.current.clear();
    if (userMarkerRef.current) {
      map.removeLayer(userMarkerRef.current);
      userMarkerRef.current = null;
    }

    const bounds = [];
    for (const p of pharmacies) {
      if (p.latitude == null || p.longitude == null) continue;
      const latlng = [Number(p.latitude), Number(p.longitude)];
      bounds.push(latlng);

      const pinClass = p.verificationStatus === 'VERIFIED' ? 'pharm-pin-verified' : 'pharm-pin-pending';
      const icon = L.divIcon({
        className: 'pharm-pin-wrap',
        html: `<div class="pharm-pin ${pinClass}">💊</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -18]
      });

      const dest = `${p.latitude},${p.longitude}`;
      const origin = userCoords ? `&origin=${userCoords.lat},${userCoords.lng}` : '';
      const itinerary = `https://www.google.com/maps/dir/?api=1&destination=${dest}${origin}`;
      const lieu = [p._quartier, p._ville, p._region].filter(Boolean).join(' · ');
      const dist = p.distanceKm != null ? `<div>🧭 ${langNow() === 'en' ? 'About' : 'À environ'} ${formatKm(p.distanceKm)}</div>` : '';
      const statsEn = langNow() === 'en';
      const stats = p.stats
        ? `<div>${Number(p.stats.n || 0)} ${statsEn ? 'report(s)' : 'relevé(s)'}${Number(p.stats.min) > 0 ? ` · ${statsEn ? 'from' : 'dès'} ${Number(p.stats.min).toLocaleString(statsEn ? 'en-US' : 'fr-FR')} FCFA` : ''}</div>`
        : '';

      const popup = `
        <div class="pharm-popup">
          <strong>🏪 ${esc(p.name)}</strong> ${badgeFor(p)}${p.isDemo === 1 ? ` <span class="badge demo">${langNow() === 'en' ? 'Demo' : 'Démo'}</span>` : ''}
          ${lieu ? `<div>📍 ${esc(lieu)}</div>` : ''}
          ${p.address ? `<div>${esc(p.address)}</div>` : ''}
          ${dist}
          ${p.openingHours ? `<div>🕐 ${esc(p.openingHours)}</div>` : ''}
          ${p.phone ? `<div>📞 ${esc(p.phone)}</div>` : ''}
          ${stats}
          <div class="pharm-popup-actions">
            <a href="/pharmacies/${p.id}" data-pharm-link="${p.id}">${langNow() === 'en' ? 'View listing' : 'Voir la fiche'}</a>
            <a href="${itinerary}" target="_blank" rel="noreferrer">🧭 ${langNow() === 'en' ? 'Directions' : 'Itinéraire'}</a>
          </div>
        </div>`;

      const marker = L.marker(latlng, { icon })
        .bindPopup(popup, { closeButton: true })
        .addTo(markersRef.current);
      markersByIdRef.current.set(String(p.id), marker);
    }

    if (userCoords) {
      const dot = L.divIcon({
        className: 'user-dot-wrap',
        html: '<div class="user-dot"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
      userMarkerRef.current = L.marker([userCoords.lat, userCoords.lng], { icon: dot })
        .bindPopup(langNow() === 'en' ? '📍 You are here' : '📍 Vous êtes ici')
        .addTo(map);
    }

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds).pad(0.12));
    } else if (bounds.length === 1) {
      map.setView(bounds[0], Math.max(map.getZoom(), 13));
    } else if (userCoords) {
      map.setView([userCoords.lat, userCoords.lng], 12);
    }
  }, [pharmacies, userCoords]);

  // Fond de carte clair/sombre selon le thème du site (bascule nuit en direct)
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const map = mapRef.current;
      if (!map || !tileRef.current) return;
      const t = currentTheme();
      map.removeLayer(tileRef.current);
      tileRef.current = L.tileLayer(TILE_LAYERS[t].url, { maxZoom: 19, attribution: TILE_LAYERS[t].attribution }).addTo(map);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  // Vol vers une pharmacie sélectionnée (liste latérale de la page /carte)
  useEffect(() => {
    if (!focusId || !mapRef.current) return;
    const marker = markersByIdRef.current.get(String(focusId));
    if (!marker) return;
    mapRef.current.flyTo(marker.getLatLng(), 15, { duration: 0.9 });
    const t = setTimeout(() => marker.openPopup(), 950);
    return () => clearTimeout(t);
  }, [focusId]);

  // Navigation SPA depuis les liens des bulles d'information (évite un rechargement complet)
  function handlePopupClick(e) {
    const a = e.target.closest?.('[data-pharm-link]');
    if (!a) return;
    e.preventDefault();
    const id = a.getAttribute('data-pharm-link');
    if (onOpenPharmacy) onOpenPharmacy(id);
    else window.location.href = `/pharmacies/${id}`;
  }

  function goToMe() {
    if (mapRef.current && userCoords) {
      mapRef.current.flyTo([userCoords.lat, userCoords.lng], 14);
    }
  }

  return (
    <div className="map-wrap" onClickCapture={handlePopupClick}>
      <div ref={containerRef} style={{ height, width: '100%' }} aria-label={t('pharmaciesMapAria')} />
      {userCoords && (
        <button type="button" className="btn outline small map-mypos-btn" onClick={goToMe}>
          {t('myPositionBtn')}
        </button>
      )}
    </div>
  );
}
