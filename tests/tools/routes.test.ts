import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleSearchRoutes, handleGetRoute } from "../../src/tools/routes.js";
import * as api from "../../src/api/camptocamp.js";

vi.mock("../../src/api/camptocamp.js");

const mockSearchRoutes = vi.mocked(api.searchRoutes);
const mockGetRoute = vi.mocked(api.getRoute);
const mockSearchWaypoints = vi.mocked(api.searchWaypoints);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("handleSearchRoutes", () => {
  it("formats results correctly", async () => {
    // Fixture mirrors the real API v6 shape: documents carry document_id, not id
    mockSearchRoutes.mockResolvedValueOnce({
      total: 2,
      documents: [
        {
          document_id: 57842,
          locales: [
            { lang: "es", title: "via gamma", title_prefix: "Barre des Écrins" },
            { lang: "fr", title: "Voie Gamma", title_prefix: "Barre des Écrins" },
          ],
          activities: ["mountain_climbing"],
          elevation_max: 4102,
          height_diff_difficulties: 1100,
          global_rating: "ED",
          rock_free_rating: "6b+",
        },
        {
          document_id: 53914,
          locales: [{ lang: "fr", title: "Arête des Cosmiques" }],
          activities: ["rock_climbing"],
          elevation_max: 3842,
        },
      ],
    });

    const result = await handleSearchRoutes({ query: "Barre des Écrins", limit: 10 });

    expect(result).toContain("Found 2 route(s)");
    expect(result).toContain("[57842] Barre des Écrins : Voie Gamma");
    expect(result).toContain("4102m");
    expect(result).toContain("Rating: ED");
    expect(result).toContain("[53914] Arête des Cosmiques");
    expect(result).not.toContain("undefined");
  });


  it("resolves an exact French location to a waypoint ID", async () => {
    mockSearchWaypoints.mockResolvedValueOnce({
      total: 3,
      documents: [
        {
          document_id: 106909,
          locales: [{ lang: "fr", title: "La Bérarde" }],
          waypoint_type: "access",
          elevation: 1700,
        },
        {
          document_id: 152303,
          locales: [{ lang: "fr", title: "Refugio San Bernardo" }],
          waypoint_type: "gite",
          elevation: 2800,
        },
      ],
    });

    mockSearchRoutes.mockResolvedValueOnce({
      total: 1,
      documents: [
        {
          document_id: 841070,
          locales: [
            {
              lang: "fr",
              title: "Yellow Cop is Watching you",
            },
          ],
          activities: ["rock_climbing"],
          global_rating: "D+",
          rock_free_rating: "6a",
        },
      ],
    });

    const result = await handleSearchRoutes({
      location: "La Bérarde",
      activities: ["rock_climbing"],
      global_rating_max: "D+",
      limit: 10,
    });

    expect(mockSearchWaypoints).toHaveBeenCalledWith(
      "La Bérarde",
      10
    );

    expect(mockSearchRoutes).toHaveBeenCalledWith(
      expect.objectContaining({
        waypointIds: [106909],
        activities: ["rock_climbing"],
        globalRatingMax: "D+",
      })
    );

    expect(result).toContain("Yellow Cop is Watching you");
  });

  it("matches location names without accents or case sensitivity", async () => {
    mockSearchWaypoints.mockResolvedValueOnce({
      total: 2,
      documents: [
        {
          document_id: 999,
          locales: [{ lang: "fr", title: "Autre endroit" }],
          waypoint_type: "access",
        },
        {
          document_id: 106909,
          locales: [{ lang: "fr", title: "La Bérarde" }],
          waypoint_type: "access",
          elevation: 1700,
        },
      ],
    });

    mockSearchRoutes.mockResolvedValueOnce({
      total: 0,
      documents: [],
    });

    await handleSearchRoutes({
      location: "LA BERARDE",
      limit: 10,
    });

    expect(mockSearchRoutes).toHaveBeenCalledWith(
      expect.objectContaining({
        waypointIds: [106909],
      })
    );
  });

  it("throws a clear error when no location waypoint is found", async () => {
    mockSearchWaypoints.mockResolvedValueOnce({
      total: 0,
      documents: [],
    });

    await expect(
      handleSearchRoutes({
        location: "Lieu totalement introuvable",
        limit: 10,
      })
    ).rejects.toThrow(
      'No Camptocamp waypoint found for location "Lieu totalement introuvable".'
    );

    expect(mockSearchRoutes).not.toHaveBeenCalled();
  });


  it("normalizes aliases before calling the route API", async () => {
    mockSearchWaypoints.mockResolvedValueOnce({
      total: 1,
      documents: [
        {
          document_id: 106909,
          locales: [{ lang: "fr", title: "La Bérarde" }],
          waypoint_type: "access",
          elevation: 1700,
        },
      ],
    });

    mockSearchRoutes.mockResolvedValueOnce({
      total: 0,
      documents: [],
    });

    await handleSearchRoutes({
      location: "La Bérarde",
      activities: ["escalade"],
      orientations: ["sud-est", "south"],
      global_rating_max: "d+",
      rock_free_rating_max: "6A",
      limit: 10,
    });

    expect(mockSearchRoutes).toHaveBeenCalledWith(
      expect.objectContaining({
        waypointIds: [106909],
        activities: ["rock_climbing"],
        orientations: ["SE", "S"],
        globalRatingMax: "D+",
        rockFreeRatingMax: "6a",
      })
    );
  });

  it("returns empty message when no results", async () => {
    mockSearchRoutes.mockResolvedValueOnce({ total: 0, documents: [] });

    const result = await handleSearchRoutes({ query: "xyznotfound", limit: 10 });

    expect(result).toBe("No routes found.");
  });

  it("falls back to first locale if fr not found", async () => {
    mockSearchRoutes.mockResolvedValueOnce({
      total: 1,
      documents: [
        {
          document_id: 10,
          locales: [{ lang: "en", title: "English Title" }],
          activities: ["hiking"],
        },
      ],
    });

    const result = await handleSearchRoutes({ query: "test", limit: 10 });

    expect(result).toContain("English Title");
  });
});

describe("handleGetRoute", () => {
  it("formats route detail correctly", async () => {
    mockGetRoute.mockResolvedValueOnce({
      document_id: 42,
      locales: [
        {
          lang: "fr",
          title: "Arête des Cosmiques",
          description: "Belle arête mixte accessible depuis l'Aiguille du Midi.",
          gear: "Crampons, piolet, corde 50m",
        },
      ],
      activities: ["rock_climbing", "ice_climbing"],
      elevation_max: 3842,
      elevation_min: 3777,
      height_diff_up: 65,
      global_rating: "TD",
      rock_free_rating: "5c",
      engagement_rating: "E2",
    });

    const result = await handleGetRoute({ id: 42 });

    expect(result).toContain("Arête des Cosmiques");
    expect(result).toContain("ID: 42");
    expect(result).not.toContain("undefined");
    expect(result).toContain("TD");
    expect(result).toContain("5c");
    expect(result).toContain("3842m");
    expect(result).toContain("Belle arête mixte");
    expect(result).toContain("Crampons");
  });

  it("handles route with minimal data", async () => {
    mockGetRoute.mockResolvedValueOnce({
      document_id: 99,
      locales: [{ lang: "fr", title: "Simple route" }],
      activities: ["hiking"],
    });

    const result = await handleGetRoute({ id: 99 });

    expect(result).toContain("Simple route");
    expect(result).toContain("ID: 99");
    expect(result).toContain("hiking");
    expect(result).not.toContain("undefined");
  });

  it("propagates API errors", async () => {
    mockGetRoute.mockRejectedValueOnce(new Error("Camptocamp API error: 404"));

    await expect(handleGetRoute({ id: 999 })).rejects.toThrow("Camptocamp API error: 404");
  });
});

describe("liste enrichie (test ChatGPT du 05/12/2026)", () => {
  it("affiche le D+ et la présence d'une trace GPS", async () => {
    mockSearchRoutes.mockResolvedValueOnce({
      total: 1,
      documents: [{ document_id: 3, locales: [{ lang: "fr", title: "Versant E", title_prefix: "Pointe de la Vélière" }], activities: ["hiking"],
        elevation_max: 2502, height_diff_up: 900, geometry: { has_geom_detail: true } }],
    });
    expect(await handleSearchRoutes({ query: "x", limit: 10, offset: 0 })).toBe(
      "Found 1 route(s). Showing 1:\n\n- [3] Pointe de la Vélière : Versant E (hiking) | Max elevation: 2502m | Elevation gain: 900m | GPS track"
    );
  });
});

describe("champs null de l'API (constaté en réel le 05/12/2026)", () => {
  it("n'affiche jamais « nullm »", async () => {
    mockSearchRoutes.mockResolvedValueOnce({
      total: 1,
      documents: [{ document_id: 1, locales: [{ lang: "fr", title: "R" }], activities: ["hiking"], elevation_max: null, height_diff_difficulties: null } as any],
    });
    const list = await handleSearchRoutes({ query: "x", limit: 10, offset: 0 });
    expect(list).toBe("Found 1 route(s). Showing 1:\n\n- [1] R (hiking)");
    mockGetRoute.mockResolvedValueOnce({
      document_id: 2, locales: [{ lang: "fr", title: "D" }], activities: ["hiking"],
      elevation_max: 3779, elevation_min: null, height_diff_up: null, height_diff_down: null,
    } as any);
    const detail = await handleGetRoute({ id: 2 });
    expect(detail).not.toContain("null");
    expect(detail).toContain("**Max elevation**: 3779m");
  });
});
