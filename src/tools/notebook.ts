import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";
import { MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE } from "../constants.js";
import type { Project, QueueEntry, StashEntry, FavoriteEntry, Paginator } from "../types.js";

const pageParams = {
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
};

export function registerNotebookTools(server: McpServer, client: AxiosInstance): void {
  // PROJECTS
  server.registerTool("ravelry_get_projects", {
    title: "Get User Projects",
    description: `List a Ravelry user's projects.
Args: username ("me" for authenticated user), page, page_size, status ("finished"|"inprogress"|"hibernating"|"frogged"), query
Returns: { projects: [{ id, name, status, started, completed, pattern, tag_names, ravelry_url }], paginator }`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      ...pageParams,
      status: z.enum(["finished", "inprogress", "hibernating", "frogged"]).optional(),
      query: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ projects: Project[]; paginator: Paginator }>(
        `/people/${params.username}/projects/list.json`,
        { params: { page: params.page, page_size: params.page_size, status: params.status, query: params.query } });
      const projects = data.projects.map((p) => ({
        id: p.id, name: p.name, permalink: p.permalink,
        status: p.status?.name, started: p.started, completed: p.completed,
        pattern: p.pattern ? { id: p.pattern.id, name: p.pattern.name } : undefined,
        tag_names: p.tag_names,
        ravelry_url: `https://www.ravelry.com/people/${params.username}/projects/${p.permalink}`,
        photo: p.photos?.[0]?.small_url,
      }));
      const text = projects.length
        ? `## ${params.username}'s Projects (${data.paginator.results} total)\n\n` +
          projects.map((p, i) => `${i + 1}. **${p.name}** — ${p.status ?? "unknown"}\n   Pattern: ${p.pattern?.name ?? "none"}\n   ${p.ravelry_url}`).join("\n")
        : `No projects found for ${params.username}.`;
      return { content: [{ type: "text", text }], structuredContent: { projects, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_project", {
    title: "Get Project Details",
    description: `Get full details for a specific project.
Args: username ("me" or Ravelry username), permalink (project permalink slug from URL)
Returns: Full project with pattern, status, dates, progress, tags, photos, URL.`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      permalink: z.string().describe("Project permalink slug"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ project: Project }>(
        `/projects/${params.username}/${params.permalink}.json`);
      const p = data.project;
      const output = {
        id: p.id, name: p.name, status: p.status?.name,
        started: p.started, completed: p.completed, progress: p.progress,
        pattern: p.pattern, made_for: p.made_for, size: p.size, tag_names: p.tag_names,
        ravelry_url: `https://www.ravelry.com/people/${params.username}/projects/${params.permalink}`,
        photos: p.photos?.map((ph) => ph.small_url),
      };
      const lines = [
        `## ${p.name}`, `**Status:** ${p.status?.name ?? "Unknown"}`,
        p.pattern ? `**Pattern:** ${p.pattern.name}` : "",
        p.started ? `**Started:** ${p.started}` : "",
        p.completed ? `**Completed:** ${p.completed}` : "",
        p.progress !== undefined ? `**Progress:** ${p.progress}%` : "",
        p.made_for ? `**Made for:** ${p.made_for}` : "",
        p.size ? `**Size:** ${p.size}` : "",
        p.tag_names?.length ? `**Tags:** ${p.tag_names.join(", ")}` : "",
        `**URL:** ${output.ravelry_url}`,
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // QUEUE
  server.registerTool("ravelry_get_queue", {
    title: "Get User Queue",
    description: `List patterns in a Ravelry user's queue (want-to-make list).
Args: username ("me" or Ravelry username), page, page_size
Returns: { queued: [{ id, name, sort_order, pattern }], paginator }`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      ...pageParams,
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ queued: QueueEntry[]; paginator: Paginator }>(
        `/people/${params.username}/queue/list.json`,
        { params: { page: params.page, page_size: params.page_size } });
      const queued = data.queued.map((q) => ({
        id: q.id, name: q.name ?? q.pattern?.name ?? "Unnamed",
        sort_order: q.sort_order,
        pattern: q.pattern ? { id: q.pattern.id, name: q.pattern.name, permalink: q.pattern.permalink } : undefined,
        photo: q.best_photo?.small_url,
      }));
      const text = queued.length
        ? `## ${params.username}'s Queue (${data.paginator.results} patterns)\n\n` +
          queued.map((q, i) => `${i + 1}. **${q.name}**`).join("\n")
        : `${params.username}'s queue is empty.`;
      return { content: [{ type: "text", text }], structuredContent: { queued, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // STASH
  server.registerTool("ravelry_get_stash", {
    title: "Get User Stash",
    description: `List yarn in a Ravelry user's stash.
Args: username ("me" or Ravelry username), page, page_size, status ("stashed"|"used"|"gifted"|"sold"|"traded"), query
Returns: { stash: [{ id, name, yarn, brand, color, skeins, yards, grams, status }], paginator }`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      ...pageParams,
      status: z.enum(["stashed", "used", "gifted", "sold", "traded"]).optional(),
      query: z.string().optional().describe("Search within stash"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ stash: StashEntry[]; paginator: Paginator }>(
        `/people/${params.username}/stash/list.json`,
        { params: { page: params.page, page_size: params.page_size, status: params.status, query: params.query } });
      const stash = data.stash.map((s) => ({
        id: s.id, name: s.name,
        yarn: s.yarn ? { id: s.yarn.id, name: s.yarn.name } : undefined,
        brand: s.yarn?.yarn_company?.name,
        color: s.color, color_family: s.color_family_name,
        skeins: s.skeins, yards: s.yards, grams: s.grams,
        status: s.stash_status?.name, photo: s.photos?.[0]?.small_url,
      }));
      const text = stash.length
        ? `## ${params.username}'s Stash (${data.paginator.results} entries)\n\n` +
          stash.map((s, i) =>
            `${i + 1}. **${s.name}** — ${s.brand ? `${s.brand} ` : ""}${s.yarn?.name ?? "?"}\n   ` +
            [s.color, s.skeins ? `${s.skeins} skein(s)` : null, s.yards ? `${s.yards}y` : null, s.status].filter(Boolean).join(" | ")
          ).join("\n")
        : `${params.username}'s stash is empty or no results for filter.`;
      return { content: [{ type: "text", text }], structuredContent: { stash, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // FAVORITES
  server.registerTool("ravelry_get_favorites", {
    title: "Get User Favorites",
    description: `List a Ravelry user's favorited items.
Args: username ("me" or Ravelry username), page, page_size, type ("pattern"|"yarn"|"project"|"person")
Returns: { favorites: [{ id, type, name, permalink, created_at, tag_names }], paginator }`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      ...pageParams,
      type: z.enum(["pattern", "yarn", "project", "person"]).optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ favorites: FavoriteEntry[]; paginator: Paginator }>(
        `/people/${params.username}/favorites/list.json`,
        { params: { page: params.page, page_size: params.page_size, type: params.type } });
      const favorites = data.favorites.map((f) => ({
        id: f.id, type: f.type, name: f.favorited?.name,
        permalink: f.favorited?.permalink, created_at: f.created_at, tag_names: f.tag_names,
      }));
      const text = favorites.length
        ? `## ${params.username}'s Favorites (${data.paginator.results} total)\n\n` +
          favorites.map((f, i) => `${i + 1}. **${f.name ?? "Unknown"}** [${f.type}]${f.tag_names?.length ? ` — ${f.tag_names.join(", ")}` : ""}`).join("\n")
        : `No favorites found for ${params.username}.`;
      return { content: [{ type: "text", text }], structuredContent: { favorites, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
