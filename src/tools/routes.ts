import { z } from "zod";
import {
  searchRoutes,
  getRoute,
  searchWaypoints,
} from "../api/camptocamp.js";
import type {
  RouteSearchResponse,
  RouteDetail,
  ActivityRatings,
  ActivityRatingKey,
} from "../api/camptocamp.js";
import {
  normalizeActivities,
  normalizeOrientations,
  validateGlobalRating,
  validateRockFreeRating,
} from "../converters/routes.js";
import { geocodeMunicipality, type Municipality } from "../api/geocoding.js";
import { bboxAround, distanceKm, normalizeName } from "../converters/geo.js";
import {
  canonicalUrl,
  imageThumbnail,
  compact,
  ACTIVITY_RATING_KEYS,
  countriesOf,
  pickLocale,
  pointFromGeom,
  routeDetailOutput,
  searchRoutesOutput,
  type ToolResult,
} from "../structured.js";

export const searchRoutesSchema = z.object({
  query: z
    .string()
    .optional()
    .describe(
      "Optional title search, for example 'Mont Blanc voie normale'. Do not use a location name here unless searching route titles."
    ),

  location: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Natural geographic location or mountain sector, for example 'La Bérarde'. The tool resolves it to a Camptocamp waypoint and searches routes associated with that waypoint."
    ),

  area_id: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Camptocamp area ID from search_areas (mountain range, French département, Swiss canton or country), e.g. 14409 for Vanoise."),

  activities: z
    .array(z.string())
    .optional()
    .describe(
      "Activities to search. Camptocamp identifiers and common aliases are accepted, for example ['rock_climbing'], ['escalade'], ['climbing'] or ['alpinisme']."
    ),

  global_rating_min: z
    .string()
    .optional()
    .describe("Minimum global difficulty, for example 'PD' or 'D-'."),

  global_rating_max: z
    .string()
    .optional()
    .describe("Maximum global difficulty, for example 'D+'."),

  rock_free_rating_min: z
    .string()
    .optional()
    .describe("Minimum free-climbing grade, for example '5a'."),

  rock_free_rating_max: z
    .string()
    .optional()
    .describe("Maximum free-climbing grade, for example '6a+'."),

  elevation_min: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Minimum route elevation in metres."),

  elevation_max: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Maximum route elevation in metres."),

  height_diff_min: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Minimum ascent elevation gain in metres."),

  height_diff_max: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Maximum ascent elevation gain in metres."),

  orientations: z
    .array(z.string())
    .optional()
    .describe(
      "Route orientations. Cardinal identifiers and common French or English names are accepted, for example ['SE'], ['sud-est'] or ['south-east']."
    ),

  near: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "French municipality (commune) to search around, for example 'Seillonnaz' or 'Seillonnaz, Ain' or 'Saint-Martin, 38'. Use with radius_km. Resolved with the IGN Géoplateforme geocoder; if several communes share the name, the tool returns the candidates instead of guessing: ask the user which one and retry with the department."
    ),

  radius_km: z
    .number()
    .positive()
    .max(50)
    .optional()
    .describe("Search radius in kilometres around 'near' (default 10, maximum 50)."),

  bbox: z
    .string()
    .optional()
    .describe(
      "Advanced raw Camptocamp bounding box. Prefer location whenever possible. Use bbox only when precise API coordinates are already known."
    ),

  sort: z
    .string()
    .optional()
    .describe(
      "Raw Camptocamp sort expression, for example a supported field or comma-separated fields."
    ),

  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .default(0)
    .describe("Number of matching routes to skip."),

  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(10)
    .describe("Maximum number of results."),
});

export const getRouteSchema = z.object({
  id: z
    .number()
    .int()
    .positive()
    .describe("Route ID from Camptocamp"),
});

export type SearchRoutesInput = z.infer<typeof searchRoutesSchema>;
export type GetRouteInput = z.infer<typeof getRouteSchema>;

function formatRouteSearchResult(response: RouteSearchResponse): string {
  if (response.documents.length === 0) {
    return "No routes found.";
  }

  const lines: string[] = [
    `Found ${response.total} route(s). Showing ${response.documents.length}:\n`,
  ];

  for (const route of response.documents) {
    const locale =
      route.locales.find((item) => item.lang === "fr") ??
      route.locales[0];

    // Comme sur camptocamp.org : « Sommet : Itinéraire » (un titre seul comme « Versant E » ne dit pas où c'est)
    const title = locale?.title_prefix
      ? `${locale.title_prefix.trim()} : ${(locale?.title ?? "Untitled").trim()}`
      : locale?.title ?? "Untitled";
    const activities = route.activities.join(", ");

    const elevationGain =
      route.height_diff_up != null
        ? ` | Elevation gain: ${route.height_diff_up}m`
        : "";

    const track = route.geometry?.has_geom_detail ? " | GPS track" : "";

    const elevation =
      route.elevation_max != null
        ? ` | Max elevation: ${route.elevation_max}m`
        : "";

    const globalRating = route.global_rating
      ? ` | Rating: ${route.global_rating}`
      : "";

    const rockRating = route.rock_free_rating
      ? ` | Free grade: ${route.rock_free_rating}`
      : "";

    const difficultyHeight =
      route.height_diff_difficulties != null
        ? ` | Difficulties height: ${route.height_diff_difficulties}m`
        : "";

    lines.push(
      `- [${route.document_id}] ${title} (${activities})` +
        `${elevation}${elevationGain}${globalRating}${rockRating}${activityRatingsText(route)}${difficultyHeight}${track}`
    );
  }

  return lines.join("\n");
}

function formatRouteDetail(route: RouteDetail): string {
  const locale =
    route.locales.find((item) => item.lang === "fr") ??
    route.locales[0];

  const lines: string[] = [];

  lines.push(
    `# ${locale?.title ?? "Untitled"} (ID: ${route.document_id})`
  );

  lines.push(`\n**Activities**: ${route.activities.join(", ")}`);

  if (route.global_rating) {
    lines.push(`**Global rating**: ${route.global_rating}`);
  }

  if (route.rock_free_rating) {
    lines.push(`**Rock free rating**: ${route.rock_free_rating}`);
  }

  if (route.rock_required_rating) {
    lines.push(
      `**Rock required rating**: ${route.rock_required_rating}`
    );
  }

  if (route.engagement_rating) {
    lines.push(`**Engagement**: ${route.engagement_rating}`);
  }

  if (route.equipment_rating) {
    lines.push(`**Equipment**: ${route.equipment_rating}`);
  }

  for (const [key, value] of Object.entries(activityRatings(route))) {
    lines.push(`**${RATING_LABELS[key as ActivityRatingKey]}**: ${value}`);
  }

  if (route.elevation_max != null) {
    lines.push(`**Max elevation**: ${route.elevation_max}m`);
  }

  if (route.elevation_min != null) {
    lines.push(`**Min elevation**: ${route.elevation_min}m`);
  }

  if (route.height_diff_up != null) {
    lines.push(`**Elevation gain**: ${route.height_diff_up}m`);
  }

  if (route.height_diff_down != null) {
    lines.push(`**Elevation loss**: ${route.height_diff_down}m`);
  }

  if (locale?.description) {
    lines.push(`\n## Description\n${locale.description}`);
  }

  if (locale?.remarks) {
    lines.push(`\n## Remarks\n${locale.remarks}`);
  }

  if (locale?.gear) {
    lines.push(`\n## Gear\n${locale.gear}`);
  }

  return lines.join("\n");
}


function normalizeLocationName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("fr");
}

type ResolvedLocation = {
  query: string;
  waypoint_id: number;
  title: string;
  match: "exact_fr" | "exact_other_language" | "first_result";
};

async function resolveLocation(
  location: string
): Promise<ResolvedLocation> {
  const response = await searchWaypoints(location, 10);

  if (response.documents.length === 0) {
    throw new Error(
      `No Camptocamp waypoint found for location "${location}".`
    );
  }

  const normalizedLocation = normalizeLocationName(location);

  const exactFrenchMatch = response.documents.find((waypoint) =>
    waypoint.locales.some(
      (locale) =>
        locale.lang === "fr" &&
        normalizeLocationName(locale.title) === normalizedLocation
    )
  );

  const resolved = (
    waypoint: (typeof response.documents)[number],
    match: ResolvedLocation["match"]
  ): ResolvedLocation => ({
    query: location,
    waypoint_id: waypoint.document_id,
    title: pickLocale(waypoint.locales)?.title ?? "Untitled",
    match,
  });

  if (exactFrenchMatch) {
    return resolved(exactFrenchMatch, "exact_fr");
  }

  const exactAnyLanguageMatch = response.documents.find((waypoint) =>
    waypoint.locales.some(
      (locale) =>
        normalizeLocationName(locale.title) === normalizedLocation
    )
  );

  if (exactAnyLanguageMatch) {
    return resolved(exactAnyLanguageMatch, "exact_other_language");
  }

  return resolved(response.documents[0], "first_result");
}

const DEFAULT_RADIUS_KM = 10;

type ResolvedNear = Municipality & { radius_km: number; query: string };

function describeMunicipality(m: Municipality): string {
  return [m.name, m.postcode, m.context].filter(Boolean).join(", ");
}

/** Résout une commune sans jamais deviner : homonymes et noms approchants sont renvoyés comme erreur explicite. */
async function resolveNear(near: string): Promise<Municipality> {
  const [rawName, ...qualifiers] = near.split(/[,(]/);
  const name = normalizeName(rawName.replace(/\b\d{2,5}\b/g, ""));
  const qualifier = normalizeName([...qualifiers, ...(rawName.match(/\b\d{2,5}\b/g) ?? [])].join(" ").replace(/\)/g, ""));
  const candidates = await geocodeMunicipality(near, 10);
  let exact = candidates.filter((c) => normalizeName(c.name) === name);
  if (exact.length > 1 && qualifier) {
    const words = qualifier.split(" ").filter(Boolean);
    const narrowed = exact.filter((c) => {
      const hay = normalizeName([c.postcode, c.context, c.citycode].filter(Boolean).join(" ")).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ");
      return words.every((w) => hay.split(" ").includes(w) || (w.length > 2 && hay.includes(w)));
    });
    if (narrowed.length) exact = narrowed;
  }
  const unique = [...new Map(exact.map((c) => [c.citycode, c])).values()];
  if (unique.length === 1) return unique[0];
  if (unique.length > 1) {
    throw new Error(
      `Several communes are named "${rawName.trim()}": ${unique.map(describeMunicipality).join(" | ")}. ` +
        `Ask the user which one, then retry with the department number or the postcode, for example "${rawName.trim()}, ${unique[1]?.context?.split(",")[0]?.trim() ?? unique[1]?.postcode ?? ""}".`
    );
  }
  const suggestions = candidates.slice(0, 5).map(describeMunicipality);
  throw new Error(
    `No French commune named "${rawName.trim()}" was found by the IGN geocoder.` +
      (suggestions.length ? ` Closest names: ${suggestions.join(" | ")}. Ask the user to confirm before retrying.` : "")
  );
}

export async function runSearchRoutes(
  input: SearchRoutesInput
): Promise<ToolResult> {
  if (input.near && (input.location || input.bbox)) {
    throw new Error("Use either 'near' (a commune and a radius), 'location' (a Camptocamp waypoint) or 'bbox', not several at once.");
  }
  if (input.radius_km !== undefined && !input.near) {
    throw new Error("'radius_km' requires 'near'.");
  }
  let near: ResolvedNear | undefined;
  if (input.near) {
    near = { ...(await resolveNear(input.near)), radius_km: input.radius_km ?? DEFAULT_RADIUS_KM, query: input.near };
  }
  const resolvedLocation = input.location
    ? await resolveLocation(input.location)
    : undefined;
  const waypointIds = resolvedLocation
    ? [resolvedLocation.waypoint_id]
    : undefined;

  const activities = normalizeActivities(input.activities);
  const orientations = normalizeOrientations(input.orientations);

  const globalRatingMin = validateGlobalRating(
    input.global_rating_min,
    "global_rating_min"
  );

  const globalRatingMax = validateGlobalRating(
    input.global_rating_max,
    "global_rating_max"
  );

  const rockFreeRatingMin = validateRockFreeRating(
    input.rock_free_rating_min,
    "rock_free_rating_min"
  );

  const rockFreeRatingMax = validateRockFreeRating(
    input.rock_free_rating_max,
    "rock_free_rating_max"
  );

  const response = await searchRoutes({
    query: input.query,
    activities,
    waypointIds,
    areaIds: input.area_id !== undefined ? [input.area_id] : undefined,

    globalRatingMin,
    globalRatingMax,

    rockFreeRatingMin,
    rockFreeRatingMax,

    elevationMin: input.elevation_min,
    elevationMax: input.elevation_max,

    heightDiffMin: input.height_diff_min,
    heightDiffMax: input.height_diff_max,

    orientations,

    bbox: near ? bboxAround(near.lat, near.lon, near.radius_km) : input.bbox,
    sort: input.sort,

    offset: input.offset,
    // Autour d'une commune : on demande l'emprise carrée puis on ne garde que le cercle.
    limit: near ? 50 : input.limit,
  });

  if (near) {
    return formatNearResult(response, near, input.limit ?? 10, input.offset ?? 0);
  }

  return {
    text: formatRouteSearchResult(response),
    structured: compact({
      total: response.total,
      count: response.documents.length,
      offset: input.offset ?? 0,
      resolved_location: resolvedLocation,
      routes: response.documents.map((route) => routeSummary(route)),
    }),
  };
}

const RATING_LABELS: Record<ActivityRatingKey, string> = {
  ski_rating: "Ski rating",
  ski_exposition: "Ski exposure",
  labande_ski_rating: "Labande ski rating",
  labande_global_rating: "Labande global rating",
  hiking_rating: "Hiking rating",
  snowshoe_rating: "Snowshoe rating",
  ice_rating: "Ice rating",
  mixed_rating: "Mixed rating",
  via_ferrata_rating: "Via ferrata rating",
  mtb_up_rating: "MTB up rating",
  mtb_down_rating: "MTB down rating",
  hiking_mtb_exposition: "Hiking/MTB exposure",
};

/** Cotations d'activité présentes (les valeurs vides ou nulles sont omises). */
export function activityRatings(route: ActivityRatings): Partial<Record<ActivityRatingKey, string>> {
  const out: Partial<Record<ActivityRatingKey, string>> = {};
  for (const key of ACTIVITY_RATING_KEYS) {
    const value = route[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim();
  }
  return out;
}

function activityRatingsText(route: ActivityRatings): string {
  return Object.entries(activityRatings(route))
    .map(([key, value]) => ` | ${RATING_LABELS[key as ActivityRatingKey]}: ${value}`)
    .join("");
}

function routeSummary(route: RouteSearchResponse["documents"][number], extra: Record<string, unknown> = {}) {
  const locale = pickLocale(route.locales);
  return compact({
    id: route.document_id,
    url: canonicalUrl("routes", route.document_id),
    title: locale?.title?.trim() || "Untitled",
    title_prefix: locale?.title_prefix?.trim() || undefined,
    activities: route.activities,
    elevation_max: route.elevation_max,
    height_diff_up: route.height_diff_up,
    height_diff_difficulties: route.height_diff_difficulties,
    global_rating: route.global_rating || undefined,
    rock_free_rating: route.rock_free_rating || undefined,
    ...activityRatings(route),
    orientations: route.orientations?.length ? route.orientations : undefined,
    countries: countriesOf(route.areas),
    location: pointFromGeom(route.geometry?.geom),
    has_track: route.geometry?.has_geom_detail === true ? true : undefined,
    ...extra,
  });
}

function formatNearResult(response: RouteSearchResponse, near: ResolvedNear, limit: number, offset: number): ToolResult {
  const within = response.documents
    .map((route) => {
      const loc = pointFromGeom(route.geometry?.geom);
      return { route, distance: loc ? distanceKm(near, loc) : undefined };
    })
    // Sans position connue, on ne peut pas affirmer qu'un itinéraire est dans le rayon : il est écarté.
    .filter((r): r is { route: typeof r.route; distance: number } => r.distance !== undefined && r.distance <= near.radius_km)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
  const place = describeMunicipality(near);
  const truncated = response.total > response.documents.length;
  const lines = [
    `Around ${place} (radius ${near.radius_km} km, commune resolved with the IGN geocoder):`,
    within.length === 0 ? "No routes found." : `Showing ${within.length} route(s), nearest first:\n`,
  ];
  for (const { route, distance } of within) {
    const t = formatRouteSearchResult({ total: 1, documents: [route] }).split("\n").pop();
    lines.push(`${t} | Distance: ${distance.toFixed(1)} km`);
  }
  if (truncated) {
    lines.push(`\nNote: the area contains more routes than were examined (${response.documents.length} of ${response.total}); narrow the filters or the radius for a complete list.`);
  }
  return {
    text: lines.join("\n"),
    structured: compact({
      total: within.length,
      count: within.length,
      offset,
      near: compact({
        query: near.query,
        commune: near.name,
        citycode: near.citycode,
        postcode: near.postcode,
        context: near.context,
        location: { lat: Number(near.lat.toFixed(6)), lon: Number(near.lon.toFixed(6)) },
        radius_km: near.radius_km,
        source: "IGN Géoplateforme",
      }),
      complete: !truncated,
      routes: within.map(({ route, distance }) => routeSummary(route, { distance_km: Number(distance.toFixed(1)) })),
    }),
  };
}

export async function handleSearchRoutes(
  input: SearchRoutesInput
): Promise<string> {
  return (await runSearchRoutes(input)).text;
}

const MAX_IMAGES = 6;

/** Photos associées à l'itinéraire, avec leur licence et un lien vers leur page (crédit). */
function routeImages(route: RouteDetail) {
  const out = [];
  for (const img of route.associations?.images ?? []) {
    const thumbnail = img.filename ? imageThumbnail(img.filename) : undefined;
    if (!thumbnail) continue;
    out.push(
      compact({
        id: img.document_id,
        url: canonicalUrl("images", img.document_id),
        thumbnail,
        title: pickLocale(img.locales?.map((l) => ({ ...l, title: l.title ?? "" })))?.title?.trim() || undefined,
        author: img.author?.trim() || undefined,
        license: img.license?.id ?? undefined,
        license_url: img.license?.url ?? undefined,
      })
    );
    if (out.length >= MAX_IMAGES) break;
  }
  return out.length ? out : undefined;
}

export async function runGetRoute(input: GetRouteInput): Promise<ToolResult> {
  const route = await getRoute(input.id);
  const locale = pickLocale(route.locales);
  const sections = (["description", "remarks", "gear"] as const).filter(
    (key) => !!locale?.[key]
  );
  return {
    text: formatRouteDetail(route),
    structured: compact({
      id: route.document_id,
      url: canonicalUrl("routes", route.document_id),
      title: locale?.title?.trim() || "Untitled",
      title_prefix: locale?.title_prefix?.trim() || undefined,
      activities: route.activities,
      global_rating: route.global_rating || undefined,
      rock_free_rating: route.rock_free_rating || undefined,
      rock_required_rating: route.rock_required_rating || undefined,
      engagement_rating: route.engagement_rating || undefined,
      equipment_rating: route.equipment_rating || undefined,
      ...activityRatings(route),
      elevation_max: route.elevation_max,
      elevation_min: route.elevation_min,
      height_diff_up: route.height_diff_up,
      height_diff_down: route.height_diff_down,
      durations: route.durations?.length ? route.durations : undefined,
      main_waypoint_id: route.main_waypoint_id,
      has_track: !!(route.geometry?.geom_detail || route.geometry?.has_geom_detail),
      images: routeImages(route),
      sections: [...sections],
    }),
  };
}

export async function handleGetRoute(
  input: GetRouteInput
): Promise<string> {
  return (await runGetRoute(input)).text;
}

export const routeToolDefinitions = [
  {
    name: "search_routes",
    title: "Rechercher des itinéraires",
    description:
      "Search Camptocamp mountain routes using natural geographic locations, a radius around any French commune (near + radius_km, e.g. hikes within 20 km of Seillonnaz), activities, difficulty, climbing grades, elevation, height difference and orientation. When location is provided, the tool automatically resolves it to a Camptocamp waypoint. Common French and English aliases are accepted for activities and orientations.",
    inputSchema: searchRoutesSchema,
    outputSchema: searchRoutesOutput,
    run: runSearchRoutes,
    handler: handleSearchRoutes,
  },
  {
    name: "get_route",
    title: "Fiche itinéraire",
    description:
      "Get full details of a specific route from Camptocamp.org by its ID, including description, ratings, elevation data and gear requirements.",
    inputSchema: getRouteSchema,
    outputSchema: routeDetailOutput,
    run: runGetRoute,
    handler: handleGetRoute,
  },
];
