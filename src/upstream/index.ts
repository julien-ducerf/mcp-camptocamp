// Outils repris de l'upstream olaurendeau/mcp-camptocamp 1.5.0 (MIT, © Olivier Laurendeau), copiés tels quels
// dans src/upstream/ (voir src/upstream/README.md). Seuls les outils ABSENTS du fork sont exposés : les 6 outils
// du fork gardent leur contrat (search_user_outings et get_outing de l'upstream ne sont pas enregistrés).
import { outingToolDefinitions } from "./tools/outings.js";
import { outingStatsToolDefinitions } from "./tools/outing-stats.js";
import { areaToolDefinitions } from "./tools/areas.js";
import { bookToolDefinitions } from "./tools/books.js";
import { articleToolDefinitions } from "./tools/articles.js";

const FORK_TOOLS = new Set(["search_user_outings", "get_outing"]);

export const upstreamToolDefinitions = [
  ...outingToolDefinitions.filter((tool) => !FORK_TOOLS.has(tool.name)),
  ...outingStatsToolDefinitions,
  ...areaToolDefinitions,
  ...bookToolDefinitions,
  ...articleToolDefinitions,
];
