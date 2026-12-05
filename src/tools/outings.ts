import { z } from "zod";
import { searchUserOutings, getOuting } from "../api/camptocamp.js";
import type { OutingSearchResponse, OutingDetail } from "../api/camptocamp.js";
import {
  canonicalUrl,
  compact,
  outingDetailOutput,
  pickLocale,
  searchUserOutingsOutput,
  type ToolResult,
} from "../structured.js";

export const searchUserOutingsSchema = z.object({
  user_id: z
    .number()
    .int()
    .positive()
    .describe("Camptocamp user ID (e.g. 430052 for username o.laurendeau)"),
  limit: z.number().int().min(1).max(50).optional().default(10).describe("Maximum number of results"),
});

export const getOutingSchema = z.object({
  id: z.number().int().positive().describe("Outing ID from Camptocamp"),
});

export type SearchUserOutingsInput = z.infer<typeof searchUserOutingsSchema>;
export type GetOutingInput = z.infer<typeof getOutingSchema>;

function formatDateRange(dateStart?: string, dateEnd?: string): string {
  if (!dateStart) return "";
  if (!dateEnd || dateStart === dateEnd) return dateStart;
  return `${dateStart} → ${dateEnd}`;
}

function formatOutingSearchResult(response: OutingSearchResponse, userId: number): string {
  if (response.documents.length === 0) {
    return `No outings found for user ${userId}.`;
  }

  const lines: string[] = [
    `Found ${response.total} outing(s) for user ${userId}. Showing ${response.documents.length}:\n`,
  ];

  for (const outing of response.documents) {
    const locale = outing.locales.find((l) => l.lang === "fr") ?? outing.locales[0];
    const title = locale?.title ?? "Untitled";
    const activities = outing.activities.join(", ");
    const date = formatDateRange(outing.date_start, outing.date_end);
    const datePart = date ? ` | ${date}` : "";
    const elevation = outing.elevation_max ? ` | Max elevation: ${outing.elevation_max}m` : "";
    const rating = outing.global_rating ? ` | Rating: ${outing.global_rating}` : "";

    lines.push(`- [${outing.document_id}] ${title} (${activities})${datePart}${elevation}${rating}`);
  }

  return lines.join("\n");
}

function formatOutingDetail(outing: OutingDetail): string {
  const locale = outing.locales.find((l) => l.lang === "fr") ?? outing.locales[0];
  const lines: string[] = [];

  lines.push(`# ${locale?.title ?? "Untitled"} (ID: ${outing.document_id})`);

  if (outing.author) {
    lines.push(`**Author**: ${outing.author.name} (user ID: ${outing.author.user_id})`);
  }

  lines.push(`\n**Activities**: ${outing.activities.join(", ")}`);

  const date = formatDateRange(outing.date_start, outing.date_end);
  if (date) lines.push(`**Date**: ${date}`);
  if (outing.participant_count) lines.push(`**Participants**: ${outing.participant_count}`);

  if (outing.global_rating) lines.push(`**Global rating**: ${outing.global_rating}`);
  if (outing.hiking_rating) lines.push(`**Hiking rating**: ${outing.hiking_rating}`);
  if (outing.rock_free_rating) lines.push(`**Rock free rating**: ${outing.rock_free_rating}`);
  if (outing.engagement_rating) lines.push(`**Engagement**: ${outing.engagement_rating}`);
  if (outing.equipment_rating) lines.push(`**Equipment**: ${outing.equipment_rating}`);
  if (outing.condition_rating) lines.push(`**Conditions**: ${outing.condition_rating}`);

  if (outing.elevation_max) lines.push(`**Max elevation**: ${outing.elevation_max}m`);
  if (outing.elevation_min) lines.push(`**Min elevation**: ${outing.elevation_min}m`);
  if (outing.height_diff_up) lines.push(`**Elevation gain**: ${outing.height_diff_up}m`);
  if (outing.height_diff_down) lines.push(`**Elevation loss**: ${outing.height_diff_down}m`);

  if (locale?.description) {
    lines.push(`\n## Description\n${locale.description}`);
  }

  if (locale?.route_description) {
    lines.push(`\n## Route description\n${locale.route_description}`);
  }

  if (locale?.conditions) {
    lines.push(`\n## Conditions\n${locale.conditions}`);
  }

  if (locale?.weather) {
    lines.push(`\n## Weather\n${locale.weather}`);
  }

  if (locale?.timing) {
    lines.push(`\n## Timing\n${locale.timing}`);
  }

  if (locale?.participants) {
    lines.push(`\n## Participants\n${locale.participants}`);
  }

  const routes = outing.associations?.routes;
  if (routes && routes.length > 0) {
    lines.push("\n## Associated routes");
    for (const route of routes) {
      const routeLocale = route.locales.find((l) => l.lang === "fr") ?? route.locales[0];
      lines.push(`- [${route.document_id}] ${routeLocale?.title ?? "Untitled"}`);
    }
  }

  return lines.join("\n");
}

export async function runSearchUserOutings(input: SearchUserOutingsInput): Promise<ToolResult> {
  const response = await searchUserOutings(input.user_id, input.limit);
  return {
    text: formatOutingSearchResult(response, input.user_id),
    structured: {
      user_id: input.user_id,
      total: response.total,
      count: response.documents.length,
      outings: response.documents.map((o) =>
        compact({
          id: o.document_id,
          url: canonicalUrl("outings", o.document_id),
          title: pickLocale(o.locales)?.title ?? "Untitled",
          activities: o.activities,
          date_start: o.date_start || undefined,
          date_end: o.date_end || undefined,
          elevation_max: o.elevation_max || undefined,
          height_diff_up: o.height_diff_up || undefined,
          global_rating: o.global_rating || undefined,
          hiking_rating: o.hiking_rating || undefined,
          rock_free_rating: o.rock_free_rating || undefined,
          author: o.author,
        })
      ),
    },
  };
}

export async function handleSearchUserOutings(input: SearchUserOutingsInput): Promise<string> {
  return (await runSearchUserOutings(input)).text;
}

export async function runGetOuting(input: GetOutingInput): Promise<ToolResult> {
  const o = await getOuting(input.id);
  const locale = pickLocale(o.locales);
  const routes = o.associations?.routes?.map((r) => ({
    id: r.document_id,
    url: canonicalUrl("routes", r.document_id),
    title: pickLocale(r.locales)?.title ?? "Untitled",
  }));
  return {
    text: formatOutingDetail(o),
    structured: compact({
      id: o.document_id,
      url: canonicalUrl("outings", o.document_id),
      title: locale?.title ?? "Untitled",
      activities: o.activities,
      date_start: o.date_start || undefined,
      date_end: o.date_end || undefined,
      author: o.author,
      participant_count: o.participant_count || undefined,
      global_rating: o.global_rating || undefined,
      hiking_rating: o.hiking_rating || undefined,
      rock_free_rating: o.rock_free_rating || undefined,
      engagement_rating: o.engagement_rating || undefined,
      equipment_rating: o.equipment_rating || undefined,
      condition_rating: o.condition_rating || undefined,
      elevation_max: o.elevation_max || undefined,
      elevation_min: o.elevation_min || undefined,
      height_diff_up: o.height_diff_up || undefined,
      height_diff_down: o.height_diff_down || undefined,
      routes: routes?.length ? routes : undefined,
      sections: (["description", "route_description", "conditions", "weather", "timing", "participants"] as const).filter(
        (k) => !!locale?.[k]
      ),
    }),
  };
}

export async function handleGetOuting(input: GetOutingInput): Promise<string> {
  return (await runGetOuting(input)).text;
}

export const outingToolDefinitions = [
  {
    name: "search_user_outings",
    title: "Sorties d'un utilisateur",
    description:
      "List outings (trip reports) published by a Camptocamp user. Returns outings with ID, title, activities, date, elevation, and rating. Use the user_id from the Camptocamp profile URL (e.g. u=430052).",
    inputSchema: searchUserOutingsSchema,
    outputSchema: searchUserOutingsOutput,
    run: runSearchUserOutings,
    handler: handleSearchUserOutings,
  },
  {
    name: "get_outing",
    title: "Fiche sortie",
    description:
      "Get full details of a specific outing (trip report) from Camptocamp.org by its ID, including description, conditions, weather, participants, and associated routes.",
    inputSchema: getOutingSchema,
    outputSchema: outingDetailOutput,
    run: runGetOuting,
    handler: handleGetOuting,
  },
];
