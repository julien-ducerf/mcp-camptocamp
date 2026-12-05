// Conversions géographiques pures (testables sans réseau).
const R = 6378137; // sphère de Web Mercator (EPSG:3857), comme l'API Camptocamp

export function toWebMercator(lat: number, lon: number): [number, number] {
  const x = (lon * Math.PI * R) / 180;
  const y = R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  return [x, y];
}

/** Distance orthodromique en km (formule de haversine, rayon terrestre moyen). */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

/**
 * Emprise EPSG:3857 « minx,miny,maxx,maxy » qui contient le cercle de rayon radiusKm.
 * En Web Mercator, les distances au sol sont dilatées d'un facteur 1/cos(lat) : on en tient compte.
 */
export function bboxAround(lat: number, lon: number, radiusKm: number): string {
  const [x, y] = toWebMercator(lat, lon);
  const d = (radiusKm * 1000) / Math.cos((lat * Math.PI) / 180);
  return [x - d, y - d, x + d, y + d].map((v) => Math.round(v)).join(",");
}

export function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[-'’]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("fr");
}
