// Contrat MCP de bout en bout (client ↔ serveur en mémoire, API mockée) :
// texte inchangé, structuredContent conforme à l'outputSchema, annotations, URL canoniques, aucun champ absent émis.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import * as api from "../src/api/camptocamp.js";
import { createServer } from "../src/server.js";

vi.mock("../src/api/camptocamp.js");
vi.mock("../src/api/geocoding.js");
import * as geo from "../src/api/geocoding.js";
const m = vi.mocked(api);

async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([createServer().connect(a), client.connect(b)]);
  return client;
}
const hasUndefinedOrNull = (v: unknown): boolean =>
  v === null || v === undefined || (typeof v === "object" && Object.values(v as object).some(hasUndefinedOrNull));

beforeEach(() => vi.clearAllMocks());

describe("contrat MCP", () => {
  it("déclare les 6 outils du fork (avec outputSchema) et les 9 repris de l'upstream, tous en lecture seule", async () => {
    const { tools } = await (await connect()).listTools();
    const fork = ["get_outing", "get_route", "get_waypoint", "search_routes", "search_user_outings", "search_waypoints"];
    const upstream = ["get_area", "get_article", "get_book", "get_outings", "outing_stats", "search_areas", "search_articles", "search_books", "search_outings"];
    expect(tools.map((t) => t.name).sort()).toEqual([...fork, ...upstream].sort());
    for (const t of tools) {
      expect(t.annotations).toMatchObject({ readOnlyHint: true, idempotentHint: true, openWorldHint: true });
      expect(t.title).toBeTruthy();
      if (fork.includes(t.name)) expect(t.outputSchema?.type).toBe("object");
    }
  });

  it("donne au modèle des consignes de source et de prudence", async () => {
    const c = await connect();
    const ins = c.getInstructions() ?? "";
    expect(ins.length).toBeLessThanOrEqual(1000);
    expect(ins).toMatch(/camptocamp\.org URL/);
    expect(ins).toMatch(/not present places from other sources/);
  });

  it("search_routes et search_waypoints acceptent area_id (de search_areas)", async () => {
    const c = await connect();
    m.searchRoutes.mockResolvedValueOnce({ total: 0, documents: [] });
    await c.callTool({ name: "search_routes", arguments: { area_id: 14409, activities: ["hiking"] } });
    expect((m.searchRoutes.mock.calls[0][0] as api.RouteSearchFilters).areaIds).toEqual([14409]);
    m.searchWaypoints.mockResolvedValueOnce({ total: 0, documents: [] });
    await c.callTool({ name: "search_waypoints", arguments: { query: "refuge", area_id: 14409 } });
    expect(m.searchWaypoints.mock.calls[0]).toEqual(["refuge", 10, undefined, 14409]);
  });

  it("search_routes : texte (sommet : itinéraire), données structurées, lieu résolu", async () => {
    m.searchWaypoints.mockResolvedValueOnce({
      total: 2,
      documents: [
        { document_id: 1, locales: [{ lang: "fr", title: "Autre" }], waypoint_type: "summit" },
        { document_id: 106909, locales: [{ lang: "fr", title: "La Bérarde" }], waypoint_type: "access" },
      ],
    });
    m.searchRoutes.mockResolvedValueOnce({
      total: 1,
      documents: [
        {
          document_id: 57842,
          locales: [{ lang: "fr", title: "Voie Gamma", title_prefix: "Barre des Écrins" }],
          activities: ["mountain_climbing"],
          elevation_max: 4102,
          global_rating: "ED",
          geometry: { geom: '{"type":"Point","coordinates":[713000.0,5610000.0]}' },
          areas: [{ document_id: 14274, area_type: "country", locales: [{ lang: "fr", title: "France" }] }],
        },
      ],
    });
    const r = await (await connect()).callTool({ name: "search_routes", arguments: { location: "la berarde" } });
    expect(r.isError).toBeFalsy();
    expect((r.content as Array<{ text: string }>)[0].text).toBe(
      "Found 1 route(s). Showing 1:\n\n- [57842] Barre des Écrins : Voie Gamma (mountain_climbing) | Max elevation: 4102m | Rating: ED"
    );
    const s = r.structuredContent as Record<string, any>;
    expect(s.resolved_location).toEqual({ query: "la berarde", waypoint_id: 106909, title: "La Bérarde", match: "exact_fr" });
    expect(s.routes[0]).toMatchObject({
      id: 57842,
      url: "https://www.camptocamp.org/routes/57842",
      title_prefix: "Barre des Écrins",
      countries: ["France"],
    });
    expect(s.routes[0].location.lat).toBeCloseTo(44.92, 1);
    expect(s.routes[0]).not.toHaveProperty("rock_free_rating");
    expect(hasUndefinedOrNull(s)).toBe(false);
  });

  it("cotations d'activité (ski, randonnée…) : texte, données structurées et fiche ; valeurs vides omises", async () => {
    m.searchRoutes.mockResolvedValueOnce({
      total: 1,
      documents: [
        {
          document_id: 1795394,
          locales: [{ lang: "fr", title: "depuis Champagny le Haut ", title_prefix: "Refuge du Plan des Gouilles" }],
          activities: ["skitouring"],
          elevation_max: 2355,
          height_diff_up: 880,
          ski_rating: "2.2",
          ski_exposition: "E1",
          labande_global_rating: null,
          hiking_rating: "",
        } as any,
      ],
    });
    const client = await connect();
    const r = await client.callTool({ name: "search_routes", arguments: { query: "Gouilles" } });
    expect(r.isError).toBeFalsy();
    expect((r.content as Array<{ text: string }>)[0].text).toContain(
      "- [1795394] Refuge du Plan des Gouilles : depuis Champagny le Haut (skitouring) | Max elevation: 2355m | Elevation gain: 880m | Ski rating: 2.2 | Ski exposure: E1"
    );
    const route = (r.structuredContent as any).routes[0];
    expect(route).toMatchObject({ title: "depuis Champagny le Haut", ski_rating: "2.2", ski_exposition: "E1" });
    expect(route).not.toHaveProperty("labande_global_rating");
    expect(route).not.toHaveProperty("hiking_rating");

    m.getRoute.mockResolvedValueOnce({
      document_id: 1795394,
      locales: [{ lang: "fr", title: "depuis Champagny le Haut", title_prefix: "Refuge du Plan des Gouilles" }],
      activities: ["skitouring"],
      labande_ski_rating: "S3",
      ski_rating: "2.2",
    } as any);
    const d = await client.callTool({ name: "get_route", arguments: { id: 1795394 } });
    expect(d.structuredContent).toMatchObject({ title_prefix: "Refuge du Plan des Gouilles", ski_rating: "2.2", labande_ski_rating: "S3" });
    expect((d.content as Array<{ text: string }>)[0].text).toContain("**Ski rating**: 2.2\n**Labande ski rating**: S3");
  });

  it("get_route : photos Camptocamp avec vignette, licence et page de crédit ; fichier inconnu ignoré", async () => {
    m.getRoute.mockResolvedValueOnce({
      document_id: 57842,
      locales: [{ lang: "fr", title: "Voie Gamma" }],
      activities: ["mountain_climbing"],
      associations: {
        images: [
          {
            document_id: 37102, filename: "1187606161_920970396.jpg", image_type: "collaborative", author: null,
            locales: [{ lang: "fr", title: "Voie Gamma" }],
            license: { id: "CC-BY-SA-3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/", attribution_url: "x" },
          },
          { document_id: 5, filename: "schema.svg", locales: [], license: null },
          { document_id: 6, filename: null },
        ],
      },
    } as any);
    const r = await (await connect()).callTool({ name: "get_route", arguments: { id: 57842 } });
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as any).images).toEqual([
      {
        id: 37102, url: "https://www.camptocamp.org/images/37102",
        thumbnail: "https://media.camptocamp.org/c2corg-active/1187606161_920970396MI.jpg",
        title: "Voie Gamma", license: "CC-BY-SA-3.0", license_url: "https://creativecommons.org/licenses/by-sa/3.0/",
      },
      { id: 5, url: "https://www.camptocamp.org/images/5", thumbnail: "https://media.camptocamp.org/c2corg-active/schemaMI.jpg" },
    ]);
  });

  it("search_routes : correspondance approximative signalée, jamais masquée", async () => {
    m.searchWaypoints.mockResolvedValueOnce({
      total: 1,
      documents: [{ document_id: 9, locales: [{ lang: "fr", title: "Seillonnaz-le-Haut" }], waypoint_type: "access" }],
    });
    m.searchRoutes.mockResolvedValueOnce({ total: 0, documents: [] });
    const r = await (await connect()).callTool({ name: "search_routes", arguments: { location: "Seillonnaz" } });
    expect((r.structuredContent as any).resolved_location.match).toBe("first_result");
    expect((r.structuredContent as any).routes).toEqual([]);
  });

  it("get_route : sections disponibles sans recopier le texte contributeur", async () => {
    m.getRoute.mockResolvedValueOnce({
      document_id: 53914,
      locales: [{ lang: "fr", title: "Arête des Cosmiques", description: "Texte libre <img src=x>", gear: "corde" }],
      activities: ["mountain_climbing"],
      elevation_max: 3842,
      geometry: { geom_detail: "{}" },
    });
    const r = await (await connect()).callTool({ name: "get_route", arguments: { id: 53914 } });
    const s = r.structuredContent as Record<string, any>;
    expect(s).toMatchObject({ id: 53914, url: "https://www.camptocamp.org/routes/53914", has_track: true, sections: ["description", "gear"] });
    expect(JSON.stringify(s)).not.toContain("Texte libre");
  });

  it("get_waypoint, search_user_outings, get_outing : structurés et URL canoniques", async () => {
    const c = await connect();
    m.getWaypoint.mockResolvedValueOnce({
      document_id: 37916, locales: [{ lang: "fr", title: "Mont Pourri" }], waypoint_type: "summit", elevation: 3779,
      geometry: { geom: '{"type":"Point","coordinates":[763671.18,5705035.6]}' },
    });
    const w = (await c.callTool({ name: "get_waypoint", arguments: { id: 37916 } })).structuredContent as any;
    expect(w).toMatchObject({ url: "https://www.camptocamp.org/waypoints/37916", elevation: 3779, sections: [] });
    expect(w.location.lon).toBeCloseTo(6.86, 1);

    m.searchUserOutings.mockResolvedValueOnce({ total: 1, documents: [{ document_id: 5, locales: [{ lang: "fr", title: "S" }], activities: ["hiking"] }] });
    const so = (await c.callTool({ name: "search_user_outings", arguments: { user_id: 1 } })).structuredContent as any;
    expect(so.outings[0]).toEqual({ id: 5, url: "https://www.camptocamp.org/outings/5", title: "S", activities: ["hiking"] });

    m.getOuting.mockResolvedValueOnce({
      document_id: 6, locales: [{ lang: "fr", title: "O", conditions: "bonnes" }], activities: ["hiking"],
      associations: { routes: [{ document_id: 7, locales: [{ lang: "fr", title: "R" }] }] },
    });
    const o = (await c.callTool({ name: "get_outing", arguments: { id: 6 } })).structuredContent as any;
    expect(o.routes).toEqual([{ id: 7, url: "https://www.camptocamp.org/routes/7", title: "R" }]);
    expect(o.sections).toEqual(["conditions"]);
  });

  it("champs null de l'API : omis, et la validation de sortie passe", async () => {
    m.searchRoutes.mockResolvedValueOnce({
      total: 1,
      documents: [{
        document_id: 3, locales: [{ lang: "fr", title: "T", title_prefix: null }], activities: ["hiking"],
        elevation_max: null, global_rating: null, orientations: null, geometry: { geom: null }, areas: null,
      } as any],
    });
    const r = await (await connect()).callTool({ name: "search_routes", arguments: { query: "x" } });
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as any).routes[0]).toEqual({ id: 3, url: "https://www.camptocamp.org/routes/3", title: "T", activities: ["hiking"] });
  });

  it("search_routes near : sortie conforme au schéma déclaré", async () => {
    vi.mocked(geo.geocodeMunicipality).mockResolvedValueOnce([{ name: "Seillonnaz", citycode: "01400", lat: 45.81, lon: 5.49 }]);
    m.searchRoutes.mockResolvedValueOnce({ total: 0, documents: [] });
    const r = await (await connect()).callTool({ name: "search_routes", arguments: { near: "Seillonnaz", radius_km: 20 } });
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as any).near).toMatchObject({ commune: "Seillonnaz", radius_km: 20, source: "IGN Géoplateforme" });
  });

  it("erreur API : isError sans structuredContent", async () => {
    m.getRoute.mockRejectedValueOnce(new Error("Camptocamp API error: 404 Not Found"));
    const r = await (await connect()).callTool({ name: "get_route", arguments: { id: 1 } });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
  });
});
