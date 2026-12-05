import type { ACTIVITY_RATING_KEYS } from "../structured.js";

const BASE_URL = "https://api.camptocamp.org";
const DEFAULT_LANG = "fr";
const DEFAULT_LIMIT = 10;

export type ActivityRatingKey = (typeof ACTIVITY_RATING_KEYS)[number];
export type ActivityRatings = Partial<Record<ActivityRatingKey, string | null>>;

export interface RouteSearchResult extends ActivityRatings {
  document_id: number;
  locales: Array<{ lang: string; title: string; title_prefix?: string }>;
  activities: string[];
  elevation_max?: number;
  height_diff_difficulties?: number;
  rock_free_rating?: string;
  global_rating?: string;
  height_diff_up?: number;
  orientations?: string[];
  geometry?: { geom?: unknown; has_geom_detail?: boolean };
  areas?: Array<{ document_id: number; area_type?: string; locales?: Array<{ lang: string; title: string }> }>;
}

export interface RouteSearchResponse {
  documents: RouteSearchResult[];
  total: number;
}

export interface RouteSearchFilters {
  query?: string;
  activities?: string[];
  waypointIds?: number[];
  areaIds?: number[];

  globalRatingMin?: string;
  globalRatingMax?: string;

  rockFreeRatingMin?: string;
  rockFreeRatingMax?: string;

  elevationMin?: number;
  elevationMax?: number;

  heightDiffMin?: number;
  heightDiffMax?: number;

  orientations?: string[];

  bbox?: string;
  sort?: string;

  offset?: number;
  limit?: number;
}

export interface RouteDetail extends ActivityRatings {
  document_id: number;
  locales: Array<{
    lang: string;
    title: string;
    title_prefix?: string;
    description?: string;
    remarks?: string;
    gear?: string;
    route_history?: string;
  }>;
  activities: string[];
  elevation_max?: number;
  elevation_min?: number;
  height_diff_up?: number;
  height_diff_down?: number;
  rock_free_rating?: string;
  rock_required_rating?: string;
  global_rating?: string;
  engagement_rating?: string;
  equipment_rating?: string;
  durations?: string[];
  main_waypoint_id?: number;
  associations?: {
    images?: Array<{
      document_id: number;
      filename?: string | null;
      image_type?: string | null;
      author?: string | null;
      locales?: Array<{ lang: string; title?: string | null }>;
      license?: { id?: string | null; url?: string | null; attribution_url?: string | null } | null;
    }>;
  };
  geometry?: {
    geom?: unknown;
    geom_detail?: string;
    has_geom_detail?: boolean;
  };
}

export interface WaypointSearchResult {
  document_id: number;
  locales: Array<{ lang: string; title: string }>;
  waypoint_type: string;
  elevation?: number;
  geometry?: { geom?: unknown };
}

export interface WaypointSearchResponse {
  documents: WaypointSearchResult[];
  total: number;
}

export interface WaypointDetail {
  document_id: number;
  locales: Array<{
    lang: string;
    title: string;
    description?: string;
    access?: string;
  }>;
  waypoint_type: string;
  elevation?: number;
  geometry?: {
    geom?: unknown;
  };
}

export async function searchRoutes(
  queryOrFilters: string | RouteSearchFilters,
  limit = DEFAULT_LIMIT,
  lang = DEFAULT_LANG
): Promise<RouteSearchResponse> {
  if (typeof queryOrFilters === "string") {
    return searchRoutesAdvanced(
      {
        query: queryOrFilters,
        limit,
      },
      lang
    );
  }

  return searchRoutesAdvanced(queryOrFilters, lang);
}

function createRangeValue(
  minimum?: string | number,
  maximum?: string | number
): string | undefined {
  if (minimum === undefined && maximum === undefined) {
    return undefined;
  }

  return `${minimum ?? ""},${maximum ?? ""}`;
}

export async function searchRoutesAdvanced(
  filters: RouteSearchFilters,
  lang = DEFAULT_LANG
): Promise<RouteSearchResponse> {
  const params = new URLSearchParams({
    lang,
    limit: String(filters.limit ?? DEFAULT_LIMIT),
  });

  if (filters.offset !== undefined) {
    params.set("offset", String(filters.offset));
  }

  if (filters.query?.trim()) {
    params.set("q", filters.query.trim());
  }

  if (filters.activities?.length) {
    params.set("act", filters.activities.join(","));
  }

  if (filters.waypointIds?.length) {
    params.set("w", filters.waypointIds.join(","));
  }

  if (filters.areaIds?.length) {
    params.set("a", filters.areaIds.join(","));
  }

  const globalRating = createRangeValue(
    filters.globalRatingMin,
    filters.globalRatingMax
  );
  if (globalRating) {
    params.set("grat", globalRating);
  }

  const rockFreeRating = createRangeValue(
    filters.rockFreeRatingMin,
    filters.rockFreeRatingMax
  );
  if (rockFreeRating) {
    params.set("frat", rockFreeRating);
  }

  const elevation = createRangeValue(
    filters.elevationMin,
    filters.elevationMax
  );
  if (elevation) {
    params.set("ele", elevation);
  }

  const heightDiff = createRangeValue(
    filters.heightDiffMin,
    filters.heightDiffMax
  );
  if (heightDiff) {
    params.set("hdif", heightDiff);
  }

  if (filters.orientations?.length) {
    params.set("fac", filters.orientations.join(","));
  }

  if (filters.bbox?.trim()) {
    params.set("bbox", filters.bbox.trim());
  }

  if (filters.sort?.trim()) {
    params.set("sort", filters.sort.trim());
  }

  const response = await fetch(`${BASE_URL}/routes?${params}`);

  if (!response.ok) {
    throw new Error(
      `Camptocamp API error: ${response.status} ${response.statusText}`
    );
  }

  return response.json() as Promise<RouteSearchResponse>;
}

export async function getRoute(id: number, lang = DEFAULT_LANG): Promise<RouteDetail> {
  const params = new URLSearchParams({ lang });
  const response = await fetch(`${BASE_URL}/routes/${id}?${params}`);
  if (!response.ok) {
    throw new Error(`Camptocamp API error: ${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<RouteDetail>;
}

export async function searchWaypoints(
  query: string,
  limit = DEFAULT_LIMIT,
  lang = DEFAULT_LANG,
  areaId?: number
): Promise<WaypointSearchResponse> {
  const params = new URLSearchParams({ q: query, limit: String(limit), lang });
  if (areaId !== undefined) params.set("a", String(areaId));
  const response = await fetch(`${BASE_URL}/waypoints?${params}`);
  if (!response.ok) {
    throw new Error(`Camptocamp API error: ${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<WaypointSearchResponse>;
}

export async function getWaypoint(id: number, lang = DEFAULT_LANG): Promise<WaypointDetail> {
  const params = new URLSearchParams({ lang });
  const response = await fetch(`${BASE_URL}/waypoints/${id}?${params}`);
  if (!response.ok) {
    throw new Error(`Camptocamp API error: ${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<WaypointDetail>;
}

export interface OutingSearchResult {
  document_id: number;
  locales: Array<{ lang: string; title: string }>;
  activities: string[];
  date_start?: string;
  date_end?: string;
  elevation_max?: number;
  height_diff_up?: number;
  global_rating?: string;
  hiking_rating?: string;
  rock_free_rating?: string;
  author?: { name: string; user_id: number };
}

export interface OutingSearchResponse {
  documents: OutingSearchResult[];
  total: number;
}

export interface OutingDetail {
  document_id: number;
  locales: Array<{
    lang: string;
    title: string;
    description?: string;
    conditions?: string;
    participants?: string;
    route_description?: string;
    timing?: string;
    weather?: string;
  }>;
  activities: string[];
  date_start?: string;
  date_end?: string;
  elevation_max?: number;
  elevation_min?: number;
  height_diff_up?: number;
  height_diff_down?: number;
  global_rating?: string;
  engagement_rating?: string;
  equipment_rating?: string;
  hiking_rating?: string;
  rock_free_rating?: string;
  condition_rating?: string;
  participant_count?: number;
  author?: { name: string; user_id: number };
  associations?: {
    routes?: Array<{
      document_id: number;
      locales: Array<{ lang: string; title: string }>;
    }>;
  };
}

export async function searchUserOutings(
  userId: number,
  limit = DEFAULT_LIMIT,
  lang = DEFAULT_LANG
): Promise<OutingSearchResponse> {
  const params = new URLSearchParams({ u: String(userId), limit: String(limit), lang });
  const response = await fetch(`${BASE_URL}/outings?${params}`);
  if (!response.ok) {
    throw new Error(`Camptocamp API error: ${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<OutingSearchResponse>;
}

export async function getOuting(id: number, lang = DEFAULT_LANG): Promise<OutingDetail> {
  const params = new URLSearchParams({ lang });
  const response = await fetch(`${BASE_URL}/outings/${id}?${params}`);
  if (!response.ok) {
    throw new Error(`Camptocamp API error: ${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<OutingDetail>;
}
