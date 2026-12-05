import { describe, it, expect, vi, afterEach } from "vitest";
import { geocodeMunicipality } from "../../src/api/geocoding.js";

afterEach(() => vi.unstubAllGlobals());

describe("geocodeMunicipality", () => {
  it("appelle la Géoplateforme en type municipality et lit le GeoJSON [lon, lat]", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        type: "FeatureCollection",
        features: [
          { geometry: { type: "Point", coordinates: [5.49, 45.81] }, properties: { name: "Seillonnaz", citycode: "01400", postcode: "01470", context: "01, Ain, Auvergne-Rhône-Alpes", score: 0.97 } },
          { geometry: { type: "Point" }, properties: { name: "sans coordonnées", citycode: "x" } },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const r = await geocodeMunicipality("Seillonnaz");
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe("https://data.geopf.fr/geocodage/search");
    expect(url.searchParams.get("type")).toBe("municipality");
    expect(r).toEqual([{ name: "Seillonnaz", citycode: "01400", postcode: "01470", context: "01, Ain, Auvergne-Rhône-Alpes", lat: 45.81, lon: 5.49, score: 0.97 }]);
  });

  it("erreur HTTP remontée", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 504, statusText: "Gateway Timeout" }));
    await expect(geocodeMunicipality("x")).rejects.toThrow(/504/);
  });
});
