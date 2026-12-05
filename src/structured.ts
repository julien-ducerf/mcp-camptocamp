// Sortie structurée (structuredContent) des outils, en plus du texte inchangé.
// Règles : aucun champ absent n'est émis (pas de null inventé), l'URL canonique pointe vers camptocamp.org,
// les coordonnées sont converties d'EPSG:3857 en WGS84 sans arrondi trompeur.
import { z } from "zod";

export const SITE_URL = "https://www.camptocamp.org";
export type DocType = "routes" | "waypoints" | "outings" | "images";
export const MEDIA_URL = "https://media.camptocamp.org/c2corg-active";

/** Vignette d'une image Camptocamp : taille MI (moyenne) ; un SVG a une vignette JPEG. */
export function imageThumbnail(filename: string): string | undefined {
  const m = /^([\w.-]+?)\.(jpe?g|png|gif|webp|svg)$/i.exec(filename);
  if (!m) return undefined;
  const ext = m[2].toLowerCase() === "svg" ? "jpg" : m[2];
  return `${MEDIA_URL}/${m[1]}MI.${ext}`;
}
export const canonicalUrl = (type: DocType, id: number) => `${SITE_URL}/${type}/${id}`;

type Locale = { lang: string; title: string; title_prefix?: string };
export function pickLocale<T extends Locale>(locales: T[] | undefined): T | undefined {
  return locales?.find((l) => l.lang === "fr") ?? locales?.[0];
}

/** Supprime les clés undefined ou null (l'API renvoie null pour un champ absent) : aucun champ absent n'est émis. */
export function compact<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null) out[k] = v;
  return out as T;
}

// geometry.geom : GeoJSON Point sérialisé (chaîne) ou objet, en EPSG:3857
export function pointFromGeom(geom: unknown): { lat: number; lon: number } | undefined {
  let g: unknown = geom;
  if (typeof g === "string") {
    try { g = JSON.parse(g); } catch { return undefined; }
  }
  const c = (g as { coordinates?: unknown })?.coordinates;
  if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") return undefined;
  const R = 6378137;
  const lon = (c[0] / R) * (180 / Math.PI);
  const lat = (2 * Math.atan(Math.exp(c[1] / R)) - Math.PI / 2) * (180 / Math.PI);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
}

export type Area = { document_id: number; area_type?: string; locales?: Locale[] };
export function countriesOf(areas: Area[] | undefined): string[] | undefined {
  const names = (areas ?? [])
    .filter((a) => a.area_type === "country")
    .map((a) => pickLocale(a.locales)?.title)
    .filter((t): t is string => !!t);
  return names.length ? names : undefined;
}

// Cotations propres à une activité (ski, randonnée, raquettes, glace, mixte, via ferrata, VTT).
export const ACTIVITY_RATING_KEYS = [
  "ski_rating",
  "ski_exposition",
  "labande_ski_rating",
  "labande_global_rating",
  "hiking_rating",
  "snowshoe_rating",
  "ice_rating",
  "mixed_rating",
  "via_ferrata_rating",
  "mtb_up_rating",
  "mtb_down_rating",
  "hiking_mtb_exposition",
] as const;

// ---------- schémas de sortie (outputSchema) ----------
const point = z.object({ lat: z.number(), lon: z.number() });
// Cotations propres à une activité, présentes seulement quand Camptocamp les renseigne.
const activityRatingFields = {
  ski_rating: z.string().optional(),
  ski_exposition: z.string().optional(),
  labande_ski_rating: z.string().optional(),
  labande_global_rating: z.string().optional(),
  hiking_rating: z.string().optional(),
  snowshoe_rating: z.string().optional(),
  ice_rating: z.string().optional(),
  mixed_rating: z.string().optional(),
  via_ferrata_rating: z.string().optional(),
  mtb_up_rating: z.string().optional(),
  mtb_down_rating: z.string().optional(),
  hiking_mtb_exposition: z.string().optional(),
};
const author = z.object({ name: z.string(), user_id: z.number() });

export const routeSummary = z.object({
  id: z.number(),
  url: z.string(),
  title: z.string(),
  title_prefix: z.string().optional(),
  activities: z.array(z.string()),
  elevation_max: z.number().optional(),
  height_diff_up: z.number().optional(),
  height_diff_difficulties: z.number().optional(),
  global_rating: z.string().optional(),
  rock_free_rating: z.string().optional(),
  ...activityRatingFields,
  orientations: z.array(z.string()).optional(),
  countries: z.array(z.string()).optional(),
  location: point.optional(),
  has_track: z.boolean().optional(),
  distance_km: z.number().optional(),
});

export const searchRoutesOutput = {
  near: z
    .object({
      query: z.string(),
      commune: z.string(),
      citycode: z.string(),
      postcode: z.string().optional(),
      context: z.string().optional(),
      location: point,
      radius_km: z.number(),
      source: z.string(),
    })
    .optional(),
  complete: z.boolean().optional(),
  total: z.number(),
  count: z.number(),
  offset: z.number(),
  resolved_location: z
    .object({
      query: z.string(),
      waypoint_id: z.number(),
      title: z.string(),
      match: z.enum(["exact_fr", "exact_other_language", "first_result"]),
    })
    .optional(),
  routes: z.array(routeSummary),
};

export const routeDetailOutput = {
  id: z.number(),
  url: z.string(),
  title: z.string(),
  title_prefix: z.string().optional(),
  activities: z.array(z.string()),
  global_rating: z.string().optional(),
  rock_free_rating: z.string().optional(),
  rock_required_rating: z.string().optional(),
  engagement_rating: z.string().optional(),
  equipment_rating: z.string().optional(),
  ...activityRatingFields,
  elevation_max: z.number().optional(),
  elevation_min: z.number().optional(),
  height_diff_up: z.number().optional(),
  height_diff_down: z.number().optional(),
  durations: z.array(z.string()).optional(),
  main_waypoint_id: z.number().optional(),
  has_track: z.boolean(),
  images: z
    .array(
      z.object({
        id: z.number(),
        url: z.string(),
        thumbnail: z.string(),
        title: z.string().optional(),
        author: z.string().optional(),
        license: z.string().optional(),
        license_url: z.string().optional(),
      })
    )
    .optional(),
  sections: z.array(z.enum(["description", "remarks", "gear"])),
};

export const waypointSummary = z.object({
  id: z.number(),
  url: z.string(),
  title: z.string(),
  waypoint_type: z.string(),
  elevation: z.number().optional(),
  location: point.optional(),
});
export const searchWaypointsOutput = { total: z.number(), count: z.number(), waypoints: z.array(waypointSummary) };
export const waypointDetailOutput = {
  id: z.number(),
  url: z.string(),
  title: z.string(),
  waypoint_type: z.string(),
  elevation: z.number().optional(),
  location: point.optional(),
  sections: z.array(z.enum(["description", "access"])),
};

export const outingSummary = z.object({
  id: z.number(),
  url: z.string(),
  title: z.string(),
  activities: z.array(z.string()),
  date_start: z.string().optional(),
  date_end: z.string().optional(),
  elevation_max: z.number().optional(),
  height_diff_up: z.number().optional(),
  global_rating: z.string().optional(),
  hiking_rating: z.string().optional(),
  rock_free_rating: z.string().optional(),
  author: author.optional(),
});
export const searchUserOutingsOutput = { user_id: z.number(), total: z.number(), count: z.number(), outings: z.array(outingSummary) };
export const outingDetailOutput = {
  id: z.number(),
  url: z.string(),
  title: z.string(),
  activities: z.array(z.string()),
  date_start: z.string().optional(),
  date_end: z.string().optional(),
  author: author.optional(),
  participant_count: z.number().optional(),
  global_rating: z.string().optional(),
  hiking_rating: z.string().optional(),
  rock_free_rating: z.string().optional(),
  engagement_rating: z.string().optional(),
  equipment_rating: z.string().optional(),
  condition_rating: z.string().optional(),
  elevation_max: z.number().optional(),
  elevation_min: z.number().optional(),
  height_diff_up: z.number().optional(),
  height_diff_down: z.number().optional(),
  routes: z.array(z.object({ id: z.number(), url: z.string(), title: z.string() })).optional(),
  sections: z.array(z.enum(["description", "route_description", "conditions", "weather", "timing", "participants"])),
};

export type ToolResult = { text: string; structured: Record<string, unknown> };
