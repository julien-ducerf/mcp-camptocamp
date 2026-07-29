# Camptocamp MCP — enhanced route search

[![Publish](https://github.com/jducerf/mcp-camptocamp/actions/workflows/publish.yml/badge.svg)](https://github.com/jducerf/mcp-camptocamp/actions/workflows/publish.yml)
[![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/Model_Context_Protocol-server-5A45FF)](https://modelcontextprotocol.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Ask an AI assistant to find mountain routes, waypoints, and trip reports from [Camptocamp.org](https://www.camptocamp.org) — using natural place names and practical filters instead of raw API parameters.

> [!IMPORTANT]
> This repository is a compatible fork of [Olivier Laurendeau's mcp-camptocamp](https://github.com/olaurendeau/mcp-camptocamp), built on his excellent original work. It extends the upstream project; it does not replace it, and this fork is not the original implementation.

## Why this project?

Mountain queries are rarely just title searches. People ask for _climbing around La Bérarde_, _AD alpine routes near Ailefroide_, or _south-east facing routes below 3,500 m_.

The original project gives MCP clients access to Camptocamp routes, waypoints, and outings. This fork keeps those tools and their schemas compatible, while making route search easier for an AI assistant to use correctly:

- place names are resolved to Camptocamp waypoints automatically;
- common French and English activity names are accepted;
- orientations and grades are normalized before reaching the API;
- invalid filters return guidance that helps the assistant correct its request.

The result is grounded mountain information from Camptocamp rather than plausible-sounding route details invented by a model. It is still a discovery tool, not a substitute for current conditions, weather, avalanche information, guidebooks, or professional judgement.

## Features

- **Natural location search** — search by mountain area or geographic name, such as `La Bérarde` or `Ailefroide`.
- **Automatic waypoint resolution** — the server searches Camptocamp waypoints, prefers an exact French match, then an exact match in another language, and otherwise uses the first result.
- **Rich route filters** — filter by activity, alpine grade, free-climbing grade, elevation, ascent height difference, orientation, or bounding box.
- **Activity aliases** — use terms such as `climbing`, `escalade`, `alpinisme`, `hiking`, `ski touring`, `mixed`, or `cascade de glace`.
- **Orientation aliases** — use cardinal values or French and English names such as `SE`, `sud-est`, or `south-east`.
- **Grade-aware validation** — alpine grades (`PD`, `AD+`, `D-`, `TD`…) and free-climbing grades (`5c`, `6a+`…) are validated separately with actionable error messages.
- **Route details** — retrieve descriptions, ratings, elevation data, height differences, remarks, and gear information.
- **Waypoint details** — find summits, huts, shelters, bivouacs, and other waypoints, including altitude and converted GPS coordinates when available.
- **User outings** — list a Camptocamp user's trip reports and retrieve conditions, weather, participants, timing, and associated routes.
- **Read-only by design** — all tools retrieve public Camptocamp data; none create or modify content.

## What's new compared to upstream?

This fork currently adds the following to the upstream `search_routes` tool:

| Capability | Upstream v1.0.3 | This fork |
|---|:---:|:---:|
| Route title search | Yes | Yes |
| Six route, waypoint, and outing tools | Yes | Yes |
| Natural geographic `location` input | — | Yes |
| Automatic location-to-waypoint resolution | — | Yes |
| Activity, grade, elevation, height-difference, and orientation filters | — | Yes |
| French and English activity aliases | — | Yes |
| French and English orientation aliases | — | Yes |
| Alpine-grade vs free-grade validation guidance | — | Yes |
| Pagination with `offset` | — | Yes |

All six upstream tools remain available. The enhancement is intentionally focused: the fork expands route search without changing the existing detail, waypoint, or outing tool contracts.

## Installation

### Requirements

- [Node.js](https://nodejs.org/) 18 or later
- `git`

The enhanced fork is not published under its own npm package or container image yet. The existing `@olaurendeau/mcp-camptocamp` package belongs to the original project and installs the upstream version. To use the features documented here, build this repository locally:

```bash
git clone https://github.com/jducerf/mcp-camptocamp.git
cd mcp-camptocamp
npm ci
npm run build
```

The MCP entry point is now:

```text
/absolute/path/to/mcp-camptocamp/dist/index.js
```

Replace that placeholder with the real absolute path in the client configurations below.

### Claude Desktop

Open Claude Desktop's MCP configuration file:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Add:

```json
{
  "mcpServers": {
    "camptocamp": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-camptocamp/dist/index.js"]
    }
  }
}
```

Restart Claude Desktop after saving the file.

### ChatGPT

This repository currently exposes a local **stdio** MCP server only. ChatGPT and the OpenAI Responses API connect to **remote** MCP servers over Streamable HTTP or HTTP/SSE, so this fork cannot be added to ChatGPT directly in its current form.

To use it with ChatGPT, first deploy it behind a compatible remote MCP transport, then add the resulting HTTPS MCP endpoint as a custom connector. See OpenAI's [MCP and Connectors guide](https://developers.openai.com/api/docs/guides/tools-connectors-mcp). A remote transport or hosted endpoint is not included in this repository.

### Cursor

Create or update `.cursor/mcp.json` in your project, or `~/.cursor/mcp.json` for a global installation:

```json
{
  "mcpServers": {
    "camptocamp": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-camptocamp/dist/index.js"]
    }
  }
}
```

Restart Cursor or reload the MCP servers after saving the file.

### Docker

You can also build the fork locally:

```bash
docker compose build mcp
```

Then configure a stdio-capable client with:

```json
{
  "mcpServers": {
    "camptocamp": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "mcp-camptocamp-mcp"]
    }
  }
}
```

## Examples

Once the server is connected, ask naturally. The MCP client translates these requests into tool calls.

### Climbing around La Bérarde

> Find climbing routes around La Bérarde, up to 6a, and show the easiest options first.

Expected route-search inputs:

```json
{
  "location": "La Bérarde",
  "activities": ["climbing"],
  "rock_free_rating_max": "6a",
  "limit": 10
}
```

### Alpine routes near Ailefroide

> Find alpine routes near Ailefroide between PD and D.

```json
{
  "location": "Ailefroide",
  "activities": ["alpinisme"],
  "global_rating_min": "PD",
  "global_rating_max": "D"
}
```

### South-east facing routes

> Show south-east facing climbing routes around La Bérarde below 3,500 metres.

```json
{
  "location": "La Bérarde",
  "activities": ["escalade"],
  "orientations": ["south-east"],
  "elevation_max": 3500
}
```

`south-east`, `sud-est`, and `SE` are all normalized to the Camptocamp orientation `SE`.

### AD routes

> Find AD alpine routes near Ailefroide.

```json
{
  "location": "Ailefroide",
  "activities": ["mountaineering"],
  "global_rating_min": "AD",
  "global_rating_max": "AD"
}
```

For a range, ask for something such as “from AD- to AD+”.

### Waypoint search

> Search for the Ailefroide waypoint, then give me the altitude and coordinates of the best match.

The assistant can first call `search_waypoints`, then pass the returned Camptocamp ID to `get_waypoint`.

### Trip reports

> List the latest ten outings published by Camptocamp user 430052, then show the conditions for outing 1915495.

The server searches outings by numeric Camptocamp user ID. It does not resolve usernames.

## Available MCP tools

| Tool | What it does | Main inputs |
|---|---|---|
| `search_routes` | Searches routes by optional title, natural location, activity, alpine/free grade ranges, elevation, height difference, orientation, bounding box, and pagination. | `query`, `location`, `activities`, grade/elevation/height filters, `orientations`, `bbox`, `sort`, `offset`, `limit` |
| `get_route` | Returns a route's title, activities, ratings, elevations, height differences, description, remarks, and gear when available. | `id` |
| `search_waypoints` | Searches Camptocamp waypoints such as summits, huts, shelters, and bivouacs. Returns ID, title, type, and elevation. | `query`, `limit` |
| `get_waypoint` | Returns waypoint type, elevation, description, access information, and GPS coordinates when geometry is available. | `id` |
| `search_user_outings` | Lists trip reports published by one Camptocamp user, with dates, activities, elevation, and global rating when available. | `user_id`, `limit` |
| `get_outing` | Returns a trip report's details, including author, dates, ratings, conditions, weather, timing, participants, and associated routes when available. | `id` |

### `search_routes` filter reference

| Input | Type | Meaning |
|---|---|---|
| `query` | string | Optional route-title search. Do not use it as a location filter. |
| `location` | string | Natural geographic name resolved automatically to a waypoint. |
| `activities` | string[] | Camptocamp activity identifiers or supported French/English aliases. |
| `global_rating_min`, `global_rating_max` | string | Alpine global grade range, from `F-` through `ABO+`. |
| `rock_free_rating_min`, `rock_free_rating_max` | string | Free-climbing grade range matching grades such as `5a`, `5c+`, or `6b+`. |
| `elevation_min`, `elevation_max` | integer | Route elevation range in metres. |
| `height_diff_min`, `height_diff_max` | integer | Ascent height-difference range in metres. |
| `orientations` | string[] | One or more cardinal orientations, including supported French/English aliases. |
| `bbox` | string | Advanced raw Camptocamp bounding box; prefer `location` when possible. |
| `sort` | string | Raw Camptocamp sort expression. |
| `offset` | integer | Number of matching routes to skip; defaults to `0`. |
| `limit` | integer | Results to return, from `1` to `50`; defaults to `10`. |

## Development

The project uses TypeScript, the official MCP SDK, Zod schemas, and Vitest. The server communicates over stdio and reads public data from `https://api.camptocamp.org`.

```bash
npm ci
npm test
npm run lint
npm run build
```

Equivalent Docker-based commands are available:

```bash
make test
make lint
make build
make docker-build
```

Contributions should preserve compatibility with the upstream tools and include tests for user-visible behavior.

## Credits

This project exists thanks to the excellent original work of **[Olivier Laurendeau](https://github.com/olaurendeau)**:

- Original project: [olaurendeau/mcp-camptocamp](https://github.com/olaurendeau/mcp-camptocamp)
- Data source: [Camptocamp.org](https://www.camptocamp.org) and its contributors
- Protocol: [Model Context Protocol](https://modelcontextprotocol.io/)

The original architecture, Camptocamp API integration, route and waypoint tools, outing tools, packaging, tests, and initial documentation come from the upstream project. This fork adds the route-search enhancements described above while retaining that foundation and attribution.

## License

Licensed under the [MIT License](LICENSE).

Copyright © 2026 Olivier Laurendeau. See the license file for the full notice.
