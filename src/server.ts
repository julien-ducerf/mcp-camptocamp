import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { routeToolDefinitions } from "./tools/routes.js";
import { waypointToolDefinitions } from "./tools/waypoints.js";
import { outingToolDefinitions } from "./tools/outings.js";

export function createServer(): McpServer {
  const server = new McpServer({
    name: "mcp-camptocamp",
    version: "1.0.0",
  });

  const allTools = [...routeToolDefinitions, ...waypointToolDefinitions, ...outingToolDefinitions];

  for (const tool of allTools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema.shape,
        outputSchema: tool.outputSchema,
        // Tous les outils lisent l'API publique Camptocamp, sans effet de bord.
        annotations: { title: tool.title, readOnlyHint: true, idempotentHint: true, openWorldHint: true },
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (input: any) => {
        try {
          const { text, structured } = await tool.run(input);
          return { content: [{ type: "text" as const, text }], structuredContent: structured };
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
