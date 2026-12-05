import { describe, it, expect, vi, beforeEach } from "vitest";
import { runSearchRoutes } from "../../src/tools/routes.js";
import * as api from "../../src/api/camptocamp.js";
import * as geo from "../../src/api/geocoding.js";
import { bboxAround, distanceKm, toWebMercator } from "../../src/converters/geo.js";

vi.mock("../../src/api/camptocamp.js");
vi.mock("../../src/api/geocoding.js");
const searchRoutes = vi.mocked(api.searchRoutes);
const geocode = vi.mocked(geo.geocodeMunicipality);

// Seillonnaz (Ain) : coordonnées approximatives de test, pas une donnée publiée par le plugin
const SEILLONNAZ = { name: "Seillonnaz", citycode: "01400", postcode: "01470", context: "01, Ain, Auvergne-Rhône-Alpes", lat: 45.81, lon: 5.49 };
const geom = (lat: number, lon: number) => JSON.stringify({ type: "Point", coordinates: toWebMercator(lat, lon) });
const route = (id: number, lat: number, lon: number) => ({
  document_id: id, locales: [{ lang: "fr", title: `R${id}` }], activities: ["hiking"], height_diff_up: 600,
  geometry: { geom: geom(lat, lon) },
});

beforeEach(() => vi.clearAllMocks());

describe("géométrie", () => {
  it("distance et emprise cohérentes", () => {
    expect(distanceKm({ lat: 45, lon: 5 }, { lat: 45.1, lon: 5 })).toBeCloseTo(11.12, 1);
    const [minx, , maxx] = bboxAround(45.81, 5.49, 20).split(",").map(Number);
    // 40 km au sol à 45,8° de latitude ≈ 57,4 km en Web Mercator
    expect((maxx - minx) / 1000).toBeCloseTo(40 / Math.cos((45.81 * Math.PI) / 180), 0);
  });
});

describe("search_routes autour d'une commune", () => {
  it("résout la commune, filtre au rayon réel, trie par distance", async () => {
    geocode.mockResolvedValueOnce([SEILLONNAZ]);
    searchRoutes.mockResolvedValueOnce({
      total: 3,
      documents: [route(1, 45.81 + 0.15, 5.49), route(2, 45.81 + 0.05, 5.49), route(3, 45.81 + 0.17, 5.49 + 0.2)],
    } as any);
    const r = await runSearchRoutes({ near: "Seillonnaz", radius_km: 20, height_diff_max: 800, offset: 0, limit: 10 });
    const call = searchRoutes.mock.calls[0][0] as api.RouteSearchFilters;
    expect(call.bbox).toBe(bboxAround(45.81, 5.49, 20));
    expect(call.heightDiffMax).toBe(800);
    const s = r.structured as any;
    expect(s.routes.map((x: any) => x.id)).toEqual([2, 1]); // 3 est dans le carré mais hors du cercle
    expect(s.routes[0].distance_km).toBeCloseTo(5.6, 0);
    expect(s.near).toMatchObject({ query: "Seillonnaz", commune: "Seillonnaz", citycode: "01400", radius_km: 20 });
    expect(s.complete).toBe(true);
    expect(r.text).toContain("Around Seillonnaz, 01470, 01, Ain");
    expect(r.text).toContain("[2] R2 (hiking) | Elevation gain: 600m | Distance: 5.6 km");
  });

  it("homonymes : renvoie les candidats sans choisir", async () => {
    geocode.mockResolvedValueOnce([
      { name: "Saint-Martin", citycode: "1", context: "38, Isère, Auvergne-Rhône-Alpes", lat: 45, lon: 5 },
      { name: "Saint-Martin", citycode: "2", context: "73, Savoie, Auvergne-Rhône-Alpes", lat: 45.5, lon: 6 },
    ]);
    await expect(runSearchRoutes({ near: "Saint-Martin", offset: 0, limit: 10 })).rejects.toThrow(/Several communes.*Isère.*Savoie.*"Saint-Martin, 73"/);
    expect(searchRoutes).not.toHaveBeenCalled();
  });

  it("homonymes départagés par le département donné", async () => {
    geocode.mockResolvedValueOnce([
      { name: "Saint-Martin", citycode: "1", context: "38, Isère, Auvergne-Rhône-Alpes", lat: 45, lon: 5 },
      { name: "Saint-Martin", citycode: "2", context: "73, Savoie, Auvergne-Rhône-Alpes", lat: 45.5, lon: 6 },
    ]);
    searchRoutes.mockResolvedValueOnce({ total: 0, documents: [] });
    const r = await runSearchRoutes({ near: "Saint-Martin, Savoie", offset: 0, limit: 10 });
    expect((r.structured as any).near.citycode).toBe("2");
    expect((r.structured as any).near.radius_km).toBe(10);
  });

  it("homonymes départagés par le numéro de département", async () => {
    geocode.mockResolvedValueOnce([
      { name: "Saint-Martin", citycode: "1", context: "38, Isère, Auvergne-Rhône-Alpes", lat: 45, lon: 5 },
      { name: "Saint-Martin", citycode: "2", context: "73, Savoie, Auvergne-Rhône-Alpes", lat: 45.5, lon: 6 },
    ]);
    searchRoutes.mockResolvedValueOnce({ total: 0, documents: [] });
    const r = await runSearchRoutes({ near: "Saint-Martin, 73", offset: 0, limit: 10 });
    expect((r.structured as any).near.citycode).toBe("2");
  });

  it("nom approchant : jamais pris pour la commune demandée", async () => {
    geocode.mockResolvedValueOnce([{ name: "Seillons-Source-d'Argens", citycode: "83", lat: 43.4, lon: 5.9 }]);
    await expect(runSearchRoutes({ near: "Seillon", offset: 0, limit: 10 })).rejects.toThrow(/No French commune named "Seillon".*Seillons/);
  });

  it("itinéraire sans position : écarté plutôt que supposé dans le rayon", async () => {
    geocode.mockResolvedValueOnce([SEILLONNAZ]);
    searchRoutes.mockResolvedValueOnce({ total: 1, documents: [{ document_id: 9, locales: [{ lang: "fr", title: "X" }], activities: ["hiking"] }] } as any);
    const r = await runSearchRoutes({ near: "Seillonnaz", offset: 0, limit: 10 });
    expect((r.structured as any).routes).toEqual([]);
  });

  it("résultats tronqués signalés", async () => {
    geocode.mockResolvedValueOnce([SEILLONNAZ]);
    searchRoutes.mockResolvedValueOnce({ total: 120, documents: [route(1, 45.82, 5.49)] } as any);
    const r = await runSearchRoutes({ near: "Seillonnaz", offset: 0, limit: 10 });
    expect((r.structured as any).complete).toBe(false);
    expect(r.text).toContain("1 of 120");
  });

  it("paramètres incompatibles refusés", async () => {
    await expect(runSearchRoutes({ near: "Seillonnaz", location: "Grand Colombier", offset: 0, limit: 10 })).rejects.toThrow(/either/);
    await expect(runSearchRoutes({ radius_km: 5, offset: 0, limit: 10 })).rejects.toThrow(/requires 'near'/);
  });
});
