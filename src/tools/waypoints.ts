import { z } from "zod";
import { searchWaypoints, getWaypoint } from "../api/camptocamp.js";
import type { WaypointSearchResponse, WaypointDetail } from "../api/camptocamp.js";
import {
  canonicalUrl,
  compact,
  pickLocale,
  pointFromGeom,
  searchWaypointsOutput,
  waypointDetailOutput,
  type ToolResult,
} from "../structured.js";

export const searchWaypointsSchema = z.object({
  query: z.string().describe("Search query for waypoints (e.g. 'Mont Blanc', 'refuge Goûter')"),
  limit: z.number().int().min(1).max(50).optional().default(10).describe("Maximum number of results"),
  area_id: z.number().int().positive().optional().describe("Camptocamp area ID from search_areas, to search only within that area"),
});

export const getWaypointSchema = z.object({
  id: z.number().int().positive().describe("Waypoint ID from Camptocamp"),
});

export type SearchWaypointsInput = z.infer<typeof searchWaypointsSchema>;
export type GetWaypointInput = z.infer<typeof getWaypointSchema>;

function formatWaypointSearchResult(response: WaypointSearchResponse): string {
  if (response.documents.length === 0) {
    return "No waypoints found.";
  }

  const lines: string[] = [`Found ${response.total} waypoint(s). Showing ${response.documents.length}:\n`];

  for (const wp of response.documents) {
    const locale = wp.locales.find((l) => l.lang === "fr") ?? wp.locales[0];
    const title = locale?.title ?? "Untitled";
    const elevation = wp.elevation ? ` | ${wp.elevation}m` : "";

    lines.push(`- [${wp.document_id}] ${title} (${wp.waypoint_type})${elevation}`);
  }

  return lines.join("\n");
}

// geometry.geom is a GeoJSON Point serialized as a string, in Web Mercator (EPSG:3857)
function parseCoordinates(geom?: unknown): { lat: number; lng: number } | undefined {
  if (!geom) return undefined;
  try {
    const parsed = (typeof geom === "string" ? JSON.parse(geom) : geom) as { coordinates?: [number, number] };
    if (!Array.isArray(parsed.coordinates)) return undefined;
    const [x, y] = parsed.coordinates;
    const R = 6378137;
    const lng = (x / R) * (180 / Math.PI);
    const lat = (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI);
    return { lat, lng };
  } catch {
    return undefined;
  }
}

function formatWaypointDetail(waypoint: WaypointDetail): string {
  const locale = waypoint.locales.find((l) => l.lang === "fr") ?? waypoint.locales[0];
  const lines: string[] = [];

  lines.push(`# ${locale?.title ?? "Untitled"} (ID: ${waypoint.document_id})`);
  lines.push(`\n**Type**: ${waypoint.waypoint_type}`);

  if (waypoint.elevation) lines.push(`**Elevation**: ${waypoint.elevation}m`);

  const coords = parseCoordinates(waypoint.geometry?.geom);
  if (coords) {
    lines.push(`**Coordinates**: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`);
  }

  if (locale?.description) {
    lines.push(`\n## Description\n${locale.description}`);
  }

  if (locale?.access) {
    lines.push(`\n## Access\n${locale.access}`);
  }

  return lines.join("\n");
}

export async function runSearchWaypoints(input: SearchWaypointsInput): Promise<ToolResult> {
  const response =
    input.area_id !== undefined
      ? await searchWaypoints(input.query, input.limit, undefined, input.area_id)
      : await searchWaypoints(input.query, input.limit);
  return {
    text: formatWaypointSearchResult(response),
    structured: {
      total: response.total,
      count: response.documents.length,
      waypoints: response.documents.map((wp) =>
        compact({
          id: wp.document_id,
          url: canonicalUrl("waypoints", wp.document_id),
          title: pickLocale(wp.locales)?.title ?? "Untitled",
          waypoint_type: wp.waypoint_type,
          elevation: wp.elevation || undefined,
          location: pointFromGeom(wp.geometry?.geom),
        })
      ),
    },
  };
}

export async function handleSearchWaypoints(input: SearchWaypointsInput): Promise<string> {
  return (await runSearchWaypoints(input)).text;
}

export async function runGetWaypoint(input: GetWaypointInput): Promise<ToolResult> {
  const waypoint = await getWaypoint(input.id);
  const locale = pickLocale(waypoint.locales);
  return {
    text: formatWaypointDetail(waypoint),
    structured: compact({
      id: waypoint.document_id,
      url: canonicalUrl("waypoints", waypoint.document_id),
      title: locale?.title ?? "Untitled",
      waypoint_type: waypoint.waypoint_type,
      elevation: waypoint.elevation || undefined,
      location: pointFromGeom(waypoint.geometry?.geom),
      sections: (["description", "access"] as const).filter((k) => !!locale?.[k]),
    }),
  };
}

export async function handleGetWaypoint(input: GetWaypointInput): Promise<string> {
  return (await runGetWaypoint(input)).text;
}

export const waypointToolDefinitions = [
  {
    name: "search_waypoints",
    title: "Rechercher des points de passage",
    description:
      "Search for waypoints (summits, shelters, huts, bivouacs) on Camptocamp.org. Returns a list of matching waypoints with basic info (ID, title, type, elevation).",
    inputSchema: searchWaypointsSchema,
    outputSchema: searchWaypointsOutput,
    run: runSearchWaypoints,
    handler: handleSearchWaypoints,
  },
  {
    name: "get_waypoint",
    title: "Fiche point de passage",
    description:
      "Get full details of a specific waypoint from Camptocamp.org by its ID, including altitude, GPS coordinates, and description.",
    inputSchema: getWaypointSchema,
    outputSchema: waypointDetailOutput,
    run: runGetWaypoint,
    handler: handleGetWaypoint,
  },
];
