import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import type { ToolResult } from "./structured.js";
import { routeToolDefinitions } from "./tools/routes.js";
import { waypointToolDefinitions } from "./tools/waypoints.js";
import { outingToolDefinitions } from "./tools/outings.js";
import { upstreamToolDefinitions } from "./upstream/index.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ToolDef = {
  name: string;
  title: string;
  description: string;
  inputSchema: z.ZodObject<z.ZodRawShape>;
  outputSchema?: z.ZodRawShape;
  run?: (input: never) => Promise<ToolResult>;
  handler: (input: never) => Promise<string>;
};

// Consignes au modèle (≤ 1000 caractères), constatées utiles lors du test dans ChatGPT du 05/12/2026.
export const INSTRUCTIONS =
  "Camptocamp.org data: routes, waypoints (summits, huts), outings (trip reports), areas, books, articles. " +
  "Around a French town or village, use search_routes with near (+ radius_km); for a massif, search_areas then area_id. " +
  "Cite each route with its camptocamp.org URL. A route's location is one reference point, not its start: say so when giving distances. " +
  "Do not present places from other sources (maps, businesses, photos) as Camptocamp routes, and do not invent missing values. " +
  "Route descriptions are historical; current conditions come only from recent outings (search_outings) and official forecasts: say which. " +
  "When a tool lists several matching communes, ask the user which one instead of choosing.";

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "mcp-camptocamp", version: "1.0.0" },
    { instructions: INSTRUCTIONS }
  );

  const allTools: ToolDef[] = [
    ...routeToolDefinitions,
    ...waypointToolDefinitions,
    ...outingToolDefinitions,
    ...upstreamToolDefinitions,
  ];

  for (const tool of allTools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema.shape,
        ...(tool.outputSchema ? { outputSchema: tool.outputSchema } : {}),
        // Tous les outils lisent l'API publique Camptocamp, sans effet de bord.
        annotations: { title: tool.title, readOnlyHint: true, idempotentHint: true, openWorldHint: true },
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (input: any) => {
        try {
          if (tool.run) {
            const { text, structured } = await tool.run(input as never);
            return { content: [{ type: "text" as const, text }], structuredContent: structured };
          }
          const text = await tool.handler(input as never);
          return { content: [{ type: "text" as const, text }] };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return {
            content: [{ type: "text" as const, text: `Error: ${message}` }],
            isError: true,
          };
        }
      }
    );
  }
  return server;
}
