# ravelry-mcp-server

An MCP (Model Context Protocol) server for the [Ravelry](https://www.ravelry.com) knitting and crochet API. Exposes 10 tools covering patterns, yarns, projects, queue, stash, and favorites.

## Setup

### 1. Get Ravelry API credentials

Go to [ravelry.com/pro/developer](https://www.ravelry.com/pro/developer) and create an app with **Basic Authentication (read-only access)**. You'll get:
- **Access Key** (your API username)
- **Personal Key** (your API password)

### 2. Install & build

```bash
cd ravelry-mcp-server
npm install
npm run build
```

### 3. Set environment variables (optional for testing)

```bash
export RAVELRY_ACCESS_KEY="your_access_key_here"
export RAVELRY_PERSONAL_KEY="your_personal_key_here"
```

You can skip this if you're setting them directly in the Claude Desktop config (recommended).

## Available Tools

| Tool | Description |
|---|---|
| `ravelry_get_current_user` | Get authenticated user info |
| `ravelry_search_people` | Search Ravelry users by username |
| `ravelry_search_patterns` | Search patterns with filters (craft, weight, category, availability…) |
| `ravelry_get_pattern` | Full pattern details by ID or permalink |
| `ravelry_get_projects` | List a user's projects (filter by status) |
| `ravelry_get_project` | Full details for a single project |
| `ravelry_get_queue` | List a user's queue |
| `ravelry_get_stash` | List a user's stash (filter by status or search) |
| `ravelry_get_favorites` | List a user's favorites (filter by type) |
| `ravelry_search_yarns` | Search yarns by name, weight, fiber |
| `ravelry_get_yarn` | Full yarn details by ID or permalink |

## Claude Desktop Configuration

The config file lives at:
```
~/Library/Application Support/Claude/claude_desktop_config.json
```

Add the `ravelry` server to your `mcpServers` object:

```json
{
  "mcpServers": {
    "ravelry": {
      "command": "node",
      "args": ["/Users/YOURUSERNAME/path/to/ravelry-mcp-server/dist/index.js"],
      "env": {
        "RAVELRY_ACCESS_KEY": "your_access_key_here",
        "RAVELRY_PERSONAL_KEY": "your_personal_key_here"
      }
    }
  }
}
```

**Tip:** Replace `/Users/YOURUSERNAME/path/to/` with the actual path where you cloned this repo. You can get the full path by running `pwd` in the project directory.

After saving, **restart Claude Desktop** for changes to take effect.

## Usage examples

- *"Search for free fingering weight sock patterns"* → `ravelry_search_patterns`
- *"Show my current projects"* → `ravelry_get_projects` with `username: "me"`
- *"What's in my queue?"* → `ravelry_get_queue` with `username: "me"`
- *"Search my stash for Malabrigo"* → `ravelry_get_stash` with `query: "Malabrigo"`
- *"Find details on Malabrigo Rios yarn"* → `ravelry_search_yarns` then `ravelry_get_yarn`

## Transport

Defaults to **stdio** (for Claude Desktop). Set `TRANSPORT=http` for a remote HTTP server on port 3000 (or `PORT=XXXX`).

```bash
TRANSPORT=http node dist/index.js
# Health check: GET http://localhost:3000/health
```
