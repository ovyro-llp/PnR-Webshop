import { Outlet } from '@/types';
import { OUTLETS } from '@/lib/data/mock-data';
import { calculateHaversineDistanceKm } from '@/lib/logistics/mangwale';

/**
 * Known Nashik serviceable pincodes and their approximate centroid coordinates
 * so Mangwale rider dispatch always has valid Nashik coordinates even if external
 * geocoding APIs are rate-limited or return imprecise results.
 */
export const NASHIK_PINCODE_CENTROIDS: Record<string, { lat: number; lng: number; area: string }> = {
  '422001': { lat: 19.9961321, lng: 73.7842211, area: 'ND Patel Road / Shalimar' },
  '422002': { lat: 19.9885, lng: 73.7795, area: 'Dwarka / Mumbai Naka' },
  '422003': { lat: 20.0118, lng: 73.7905, area: 'Panchavati' },
  '422004': { lat: 20.0155, lng: 73.7765, area: 'Meri / Mhasrul' },
  '422005': { lat: 20.0043996, lng: 73.7579984, area: 'Cycle Circle / College Road' },
  '422006': { lat: 19.9562, lng: 73.8168, area: 'Nashik Road' },
  '422007': { lat: 19.9942, lng: 73.7295, area: 'Satpur MIDC' },
  '422008': { lat: 19.9748, lng: 73.7492, area: 'Indira Nagar / Pathardi' },
  '422009': { lat: 19.9785, lng: 73.7652, area: 'Govind Nagar / Tidke Colony' },
  '422010': { lat: 19.9612, lng: 73.7555, area: 'Ambad / Cidco' },
  '422011': { lat: 19.9852, lng: 73.8142, area: 'Jail Road / Upnagar' },
  '422012': { lat: 19.9922, lng: 73.7362, area: 'Mahatma Nagar / Parijat Nagar' },
  '422013': { lat: 20.0191196, lng: 73.7642552, area: 'Gangapur Road / Sahdev Nagar' },
  '422101': { lat: 19.9485, lng: 73.8312, area: 'Deolali' },
  '422222': { lat: 20.0285, lng: 73.7445, area: 'Gangapur Dam / Makhmalabad' },
};

export function isNashikServiceablePincode(pincode?: string): boolean {
  if (!pincode) return false;
  const clean = pincode.replace(/\D/g, '').slice(0, 6);
  if (clean.length !== 6) return false;
  if (NASHIK_PINCODE_CENTROIDS[clean]) return true;
  // All Nashik city & district pincodes start with 422 (422001 - 422999)
  return clean.startsWith('422');
}

function isWithinNashikBounds(lat: number, lng: number): boolean {
  return lat >= 19.85 && lat <= 20.15 && lng >= 73.65 && lng <= 73.95;
}

export interface ForwardGeocodeResult {
  lat: number;
  lng: number;
  area: string;
  source: 'GOOGLE_MAPS' | 'NOMINATIM' | 'PINCODE_CENTROID';
}

/**
 * Forward-geocodes a Razorpay Magic Checkout shipping address into Nashik coordinates
 * for Mangwale rider dispatch and nearest-outlet routing.
 */
export async function forwardGeocodeAddress(params: {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  zipcode?: string;
}): Promise<ForwardGeocodeResult> {
  const cleanZip = (params.zipcode || '').replace(/\D/g, '').slice(0, 6);
  const rawLine1 = String(params.line1 || '').trim();
  const rawLine2 = String(params.line2 || '').trim();
  const rawCity = String(params.city || 'Nashik').trim();
  const rawState = String(params.state || 'Maharashtra').trim();

  const parts = [rawLine1];
  if (rawLine2 && !rawLine1.toLowerCase().includes(rawLine2.toLowerCase())) {
    parts.push(rawLine2);
  }
  if (rawCity && !rawLine1.toLowerCase().includes(rawCity.toLowerCase())) {
    parts.push(rawCity);
  }
  if (rawState && !rawLine1.toLowerCase().includes(rawState.toLowerCase())) {
    parts.push(rawState);
  }
  if (cleanZip && !rawLine1.includes(cleanZip)) {
    parts.push(cleanZip);
  }
  parts.push('India');

  const fullQuery = parts.filter((s) => Boolean(s && s.trim())).join(', ');

  // Strip leading flat/apartment number (e.g. "E-402, " or "Flat 201, ") as a secondary query
  // if the full address only yields an APPROXIMATE result.
  const strippedLine1 = rawLine1.replace(/^[a-zA-Z0-9\-\/\s]{1,18},\s*/, '').trim();
  const buildingQuery =
    strippedLine1 && strippedLine1 !== rawLine1
      ? [strippedLine1, rawLine2 && !strippedLine1.toLowerCase().includes(rawLine2.toLowerCase()) ? rawLine2 : '', rawCity, rawState, cleanZip, 'India']
          .filter((s) => Boolean(s && s.trim()))
          .join(', ')
      : '';

  const googleApiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  // 1. Try Google Maps Geocoding API
  if (googleApiKey && googleApiKey.trim() !== '' && fullQuery.length > 5) {
    try {
      const fetchGoogle = async (query: string) => {
        const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&components=country:IN&key=${googleApiKey}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (!res.ok) return null;
        const data = await res.json();
        const first = data?.results?.[0];
        const loc = first?.geometry?.location;
        const locType = first?.geometry?.location_type;
        if (loc && typeof loc.lat === 'number' && typeof loc.lng === 'number' && isWithinNashikBounds(loc.lat, loc.lng)) {
          return { lat: loc.lat, lng: loc.lng, locType };
        }
        return null;
      };

      let best = await fetchGoogle(fullQuery);
      if ((!best || best.locType === 'APPROXIMATE') && buildingQuery) {
        const buildingMatch = await fetchGoogle(buildingQuery);
        if (buildingMatch && (!best || buildingMatch.locType !== 'APPROXIMATE')) {
          best = buildingMatch;
        }
      }

      if (best) {
        return {
          lat: best.lat,
          lng: best.lng,
          area: params.line2 || NASHIK_PINCODE_CENTROIDS[cleanZip]?.area || 'Nashik City',
          source: 'GOOGLE_MAPS',
        };
      }
    } catch (err) {
      console.warn('[ForwardGeocode] Google Maps lookup failed:', err);
    }
  }

  // 2. Fallback to OpenStreetMap Nominatim
  if (fullQuery.length > 5) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(fullQuery)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'PuffsNRolls-Storefront/1.0 (https://shop.puffsnrolls.com)' },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const lat = parseFloat(data[0].lat);
          const lng = parseFloat(data[0].lon);
          if (!isNaN(lat) && !isNaN(lng) && isWithinNashikBounds(lat, lng)) {
            return {
              lat,
              lng,
              area: params.line2 || NASHIK_PINCODE_CENTROIDS[cleanZip]?.area || 'Nashik City',
              source: 'NOMINATIM',
            };
          }
        }
      }
    } catch (err) {
      console.warn('[ForwardGeocode] Nominatim lookup failed:', err);
    }
  }

  // 3. Reliable Pincode Centroid Fallback
  const centroid = NASHIK_PINCODE_CENTROIDS[cleanZip] || NASHIK_PINCODE_CENTROIDS['422005'];
  return {
    lat: centroid.lat,
    lng: centroid.lng,
    area: params.line2 || centroid.area,
    source: 'PINCODE_CENTROID',
  };
}

/**
 * Selects the nearest open outlet to the given coordinates.
 */
export function findNearestOpenOutlet(
  lat: number,
  lng: number,
  candidateOutlets?: Outlet[]
): Outlet {
  const outlets = candidateOutlets && candidateOutlets.length > 0 ? candidateOutlets : OUTLETS;
  const openOutlets = outlets.filter((o) => o.isOpen !== false);
  const pool = openOutlets.length > 0 ? openOutlets : outlets;

  let nearest = pool[0];
  let minKm = Infinity;
  for (const outlet of pool) {
    if (outlet.coordinates) {
      const dist = calculateHaversineDistanceKm(lat, lng, outlet.coordinates.lat, outlet.coordinates.lng);
      if (dist < minKm) {
        minKm = dist;
        nearest = outlet;
      }
    }
  }
  return nearest;
}
