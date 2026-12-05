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

export function createServer(): McpServer {
  const server = new McpServer({
    name: "mcp-camptocamp",
    version: "1.0.0",
  });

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
