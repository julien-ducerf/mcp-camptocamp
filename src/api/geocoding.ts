// Géocodage des communes françaises par la Géoplateforme IGN (service public ouvert, sans clé,
// limite publiée : 50 requêtes/s par IP). Réponse GeoJSON : coordonnées [lon, lat] en WGS84.
const GEOCODE_URL = "https://data.geopf.fr/geocodage/search";

export interface Municipality {
  name: string;
  citycode: string;
  postcode?: string;
  /** ex. "01, Ain, Auvergne-Rhône-Alpes" */
  context?: string;
  lat: number;
  lon: number;
  score?: number;
}

interface GeocodeFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: { name?: string; city?: string; citycode?: string; postcode?: string; context?: string; score?: number };
}

export async function geocodeMunicipality(query: string, limit = 5): Promise<Municipality[]> {
  const params = new URLSearchParams({ q: query, type: "municipality", limit: String(limit) });
  const response = await fetch(`${GEOCODE_URL}?${params}`, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`Géoplateforme geocoding error: ${response.status} ${response.statusText}`);
  }
  const body = (await response.json()) as { features?: GeocodeFeature[] };
  const out: Municipality[] = [];
  for (const f of body.features ?? []) {
    const c = f.geometry?.coordinates;
    const p = f.properties ?? {};
    const name = p.name ?? p.city;
    if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number" || !name || !p.citycode) continue;
    out.push({ name, citycode: p.citycode, postcode: p.postcode || undefined, context: p.context || undefined, lon: c[0], lat: c[1], score: p.score });
  }
  return out;
}
