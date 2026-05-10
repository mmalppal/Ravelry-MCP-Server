import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";
import { MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE } from "../constants.js";
import type { Project, QueueEntry, StashEntry, FavoriteEntry, Pack, Paginator } from "../types.js";

const pageParams = {
  page: z.number().int().min(1).default(1),
  page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
};

export function registerNotebookTools(server: McpServer, client: AxiosInstance): void {
  // ─── PROJECTS ──────────────────────────────────────────────────────────────
  server.registerTool("ravelry_get_projects", {
    title: "Get User Projects",
    description: `List a Ravelry user's projects.
Args: username ("me" for authenticated user), page, page_size, status ("finished"|"inprogress"|"hibernating"|"frogged"), query
Returns all API fields: id, name, permalink, status, craft_id, craft_name, started, completed, progress, rating, gauge fields, size, made_for, notes, tag_names, pattern, favorites_count, comments_count, photos_count, first_photo, user, personal_attributes, packs, links`,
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
        ...p,
        ravelry_url: `https://www.ravelry.com/people/${params.username}/projects/${p.permalink}`,
      }));
      const text = projects.length
        ? `## ${params.username}'s Projects (${data.paginator.results} total)\n\n` +
        projects.map((p, i) => `${i + 1}. **${p.name}** — ${p.status?.name ?? "unknown"}\n   Pattern: ${p.pattern?.name ?? p.pattern_name ?? "none"}\n   ${p.ravelry_url}`).join("\n")
        : `No projects found for ${params.username}.`;
      return { content: [{ type: "text", text }], structuredContent: { projects, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_project", {
    title: "Get Project Details",
    description: `Get full details for a specific project.
Args: username ("me" or Ravelry username), permalink (project permalink slug from URL)
Returns all API fields: id, name, permalink, status, craft_id, craft_name, started, completed, progress, rating, all gauge fields, size, made_for, notes, notes_html, tag_names, pattern, favorites_count, comments_count, photos_count, first_photo, photos, user, personal_attributes, packs, links.`,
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
        ...p,
        ravelry_url: `https://www.ravelry.com/people/${params.username}/projects/${params.permalink}`,
      };
      const lines = [
        `## ${p.name}`,
        `**Status:** ${p.status?.name ?? "Unknown"}`,
        p.pattern ? `**Pattern:** ${p.pattern.name}` : p.pattern_name ? `**Pattern:** ${p.pattern_name}` : "",
        p.craft_name ? `**Craft:** ${p.craft_name}` : "",
        p.started ? `**Started:** ${p.started}` : "",
        p.completed ? `**Completed:** ${p.completed}` : "",
        p.progress !== undefined ? `**Progress:** ${p.progress}%` : "",
        p.rating !== undefined ? `**Rating:** ${p.rating}/5` : "",
        p.size ? `**Size:** ${p.size}` : "",
        p.made_for ? `**Made for:** ${p.made_for}` : "",
        p.tag_names?.length ? `**Tags:** ${p.tag_names.join(", ")}` : "",
        `**URL:** ${output.ravelry_url}`,
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── QUEUE ─────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_get_queue", {
    title: "Get User Queue",
    description: `List patterns in a Ravelry user's queue (want-to-make list).
Args: username ("me" or Ravelry username), page, page_size
Returns all API fields: id, name, sort_order, tag_names, created_at, pattern, personal_attributes, best_photo`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      ...pageParams,
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ queued_projects?: QueueEntry[]; queued?: QueueEntry[]; paginator: Paginator }>(
        `/people/${params.username}/queue/list.json`,
        { params: { page: params.page, page_size: params.page_size } });
      const queued = data.queued_projects ?? data.queued ?? [];
      const text = queued.length
        ? `## ${params.username}'s Queue (${data.paginator.results} patterns)\n\n` +
        queued.map((q, i) => `${i + 1}. **${q.name ?? (q as any).pattern_name ?? q.pattern?.name ?? "Unnamed"}**${q.tag_names?.length ? ` — ${q.tag_names.join(", ")}` : ""}`).join("\n")
        : `${params.username}'s queue is empty.`;
      return { content: [{ type: "text", text }], structuredContent: { queued, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── STASH ─────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_get_stash", {
    title: "Get User Stash",
    description: `List yarn in a Ravelry user's stash.
Args: username ("me" or Ravelry username), page, page_size, status ("stashed"|"used"|"gifted"|"sold"|"traded"), query
Returns all API fields: id, name, permalink, yarn, colorway_name, color_family_name, dye_lot, location, handspun, has_photo, skeins, grams, yards, long_yarn_weight_name, personal_yarn_weight, stash_status, tag_names, notes, favorites_count, comments_count, first_photo, user, packs, created_at, updated_at`,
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
      const stash = data.stash;
      const text = stash.length
        ? `## ${params.username}'s Stash (${data.paginator.results} entries)\n\n` +
        stash.map((s, i) =>
          `${i + 1}. **${s.name}** (ID: ${s.id}) — ${s.yarn?.yarn_company_name ?? s.yarn?.yarn_company?.name ?? ""}${s.yarn?.name ?? "?"}\n   ` +
          [s.colorway_name, s.skeins ? `${s.skeins} skein(s)` : null, s.yards ? `${s.yards} yds` : null, s.grams ? `${s.grams}g` : null, s.stash_status?.name, s.packs?.length ? `packs: [${s.packs.map(p => p.id).filter(Boolean).join(", ")}]` : null].filter(Boolean).join(" | ")
        ).join("\n")
        : `${params.username}'s stash is empty or no results for filter.`;
      return { content: [{ type: "text", text }], structuredContent: { stash, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_stash", {
    title: "Create Stash Entry",
    description: `Add a new stash entry for a user, with optional pack details (colorway, skeins, yardage, etc.) in a single call.
Args:
  - username: "me" or Ravelry username
  - name: name for the stash entry (required)
  - yarn_id: integer ID of the yarn to stash (optional)
  - dye_lot: dye lot descriptor (optional)
  - location: where stash is stored (optional)
  - notes: notes text (optional)
  - stash_status_id: 1 (active), 2 (used up), 3 (will trade/sell), 4 (gone/sold)
  - tag_list: space-delimited tags
  Pack fields (all optional, nested under "pack" in the request):
  - colorway: colorway name
  - skeins: number of skeins
  - total_yards: total yardage
  - total_grams: total weight in grams
  - total_meters: total meterage
  - shop_name: shop where purchased
Returns: newly created stash record with all fields including pack ID`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      name: z.string().describe("Name for the stash entry"),
      yarn_id: z.number().int().optional(),
      dye_lot: z.string().optional(),
      location: z.string().optional(),
      notes: z.string().optional(),
      stash_status_id: z.number().int().optional(),
      tag_list: z.string().optional(),
      // Pack fields
      colorway: z.string().optional().describe("Colorway name"),
      skeins: z.number().optional().describe("Number of skeins"),
      total_yards: z.number().optional().describe("Total yardage"),
      total_grams: z.number().optional().describe("Total weight in grams"),
      total_meters: z.number().optional().describe("Total meterage"),
      shop_name: z.string().optional().describe("Shop where yarn was purchased"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, colorway, skeins, total_yards, total_grams, total_meters, shop_name, ...stashParams } = params;

      const payload: any = { ...stashParams };

      // If any pack fields were provided, nest them under "pack"
      const packFields = { colorway, skeins, total_yards, total_grams, total_meters, shop_name };
      const hasPackData = Object.values(packFields).some(v => v !== undefined);
      if (hasPackData) payload.pack = packFields;

      const { data } = await client.post<{ stash: StashEntry }>(`/people/${username}/stash/create.json`, payload);
      const s = data.stash;
      const packLine = s.packs?.[0]?.id ? `\n**Pack ID:** ${s.packs[0].id}` : "";
      return { content: [{ type: "text", text: `Successfully created stash entry: ${s.name} (ID: ${s.id})${packLine}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── PACKS ─────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_create_pack", {
    title: "Create Yarn Pack",
    description: `Create a pack (yarn allocation) under a stash entry or project.
Args:
  - stash_id: stash entry to attach to
  - project_id: project to attach to
  - yarn_id: Ravelry yarn ID
  - skeins: number of skeins
  - colorway: colorway name
  - dye_lot: dye lot
  - total_grams, total_yards, total_meters, total_ounces: amounts
  - shop_id, shop_name: where purchased
  - personal_name: personal label for the pack
Returns: newly created pack record with all fields`,
    inputSchema: z.object({
      stash_id: z.number().int().optional(),
      project_id: z.number().int().optional(),
      yarn_id: z.number().int().optional(),
      skeins: z.union([z.string(), z.number()]).optional(),
      colorway: z.string().optional(),
      dye_lot: z.string().optional(),
      total_grams: z.number().optional(),
      total_yards: z.number().optional(),
      total_meters: z.number().optional(),
      total_ounces: z.number().optional(),
      shop_id: z.number().int().optional(),
      shop_name: z.string().optional(),
      personal_name: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ pack: any }>(`/packs/create.json`, params);
      const p = data.pack;
      let target = "unknown";
      if (p.stash_id) target = "stash " + p.stash_id;
      else if (p.project_id) target = "project " + p.project_id;
      return { content: [{ type: "text", text: `Successfully created pack (ID: ${p.id}) for ${target}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_show_stash", {
    title: "Get Stash Entry",
    description: `Get full details for a single stash entry.
Args: username ("me" or Ravelry username), id (stash entry ID)
Returns all API fields: id, name, permalink, yarn, colorway_name, color_family_name, dye_lot, location, handspun, has_photo, skeins, grams, yards, long_yarn_weight_name, personal_yarn_weight, stash_status, tag_names, notes, favorites_count, comments_count, first_photo, photos, user, packs, created_at, updated_at`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Stash entry ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ stash: StashEntry }>(
        `/people/${params.username}/stash/${params.id}.json`);
      const s = data.stash;
      const lines = [
        `## ${s.name}`,
        s.yarn ? `**Yarn:** ${s.yarn.yarn_company_name ?? s.yarn.yarn_company?.name ?? ""} ${s.yarn.name}` : "",
        s.colorway_name ? `**Colorway:** ${s.colorway_name}` : "",
        s.stash_status ? `**Status:** ${s.stash_status.name}` : "",
        s.skeins !== undefined ? `**Skeins:** ${s.skeins}` : "",
        s.yards !== undefined ? `**Yards:** ${s.yards}` : "",
        s.grams !== undefined ? `**Grams:** ${s.grams}` : "",
        s.location ? `**Location:** ${s.location}` : "",
        s.dye_lot ? `**Dye lot:** ${s.dye_lot}` : "",
        s.notes ? `**Notes:** ${s.notes}` : "",
        s.tag_names?.length ? `**Tags:** ${s.tag_names.join(", ")}` : "",
        s.packs?.[0]?.id ? `**Pack ID:** ${s.packs[0].id}` : "",
        `**Has photo:** ${s.has_photo ? "yes" : "no"}`,
        s.first_photo ? `**Photo URL:** ${(s.first_photo as any).medium_url ?? (s.first_photo as any).small_url ?? JSON.stringify(s.first_photo)}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_stash", {
    title: "Update Stash Entry",
    description: `Update an existing stash entry.
Args: username ("me" or Ravelry username), id (stash entry ID), plus any fields to update.
Updatable fields: name, yarn_id, dye_lot, location, notes, stash_status_id, tag_list, colorway_name, skeins, grams, yards
Returns: updated stash record with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Stash entry ID"),
      name: z.string().optional(),
      yarn_id: z.number().int().optional(),
      dye_lot: z.string().optional(),
      colorway_name: z.string().optional(),
      location: z.string().optional(),
      notes: z.string().optional(),
      stash_status_id: z.number().int().optional(),
      tag_list: z.string().optional(),
      skeins: z.number().optional(),
      grams: z.number().optional(),
      yards: z.number().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, ...dataParams } = params;
      const { data } = await client.post<{ stash: StashEntry }>(
        `/people/${username}/stash/${id}.json`, dataParams);
      const s = data.stash;
      return { content: [{ type: "text", text: `Successfully updated stash entry: ${s.name} (ID: ${s.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_stash_photo", {
    title: "Add Photo to Stash Entry",
    description: `Add a photo to a stash entry using an uploaded image or a source URL.
Args:
  - username: "me" or Ravelry username
  - id: stash entry ID
  - image_id: ID from a prior /upload/image.json upload (provide this OR source_url)
  - source_url: URL of the image to use — preferably high-res (provide this OR image_id)
Returns: status_token — use ravelry_get_photo_status to poll until processing is complete.
Note: photo processing is async and typically completes within a few seconds.`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Stash entry ID"),
      image_id: z.number().int().optional().describe("Uploaded image ID from /upload/image.json — provide this OR source_url"),
      source_url: z.string().optional().describe("URL of image to use (high-res preferred) — provide this OR image_id"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      if (params.image_id === undefined && params.source_url === undefined) {
        return { content: [{ type: "text", text: "Error: provide either image_id or source_url" }] };
      }
      const { username, id, ...body } = params;
      // Ravelry's create_photo endpoints expect form-encoded params, not JSON
      const form = new URLSearchParams();
      if (body.image_id !== undefined) form.append("image_id", String(body.image_id));
      if (body.source_url !== undefined) form.append("source_url", body.source_url);
      const { data } = await client.post<Record<string, unknown>>(
        `/people/${username}/stash/${id}/create_photo.json`, form,
        { headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      // Surface the raw response so we can see exactly what Ravelry returned
      const token = data["status_token"] as string | undefined;
      if (!token) {
        return {
          content: [{ type: "text", text: `Ravelry response (no status_token returned):\n${JSON.stringify(data, null, 2)}` }],
          structuredContent: data,
        };
      }
      return {
        content: [{ type: "text", text: `Photo processing started.\nStatus token: ${token}\nFull response: ${JSON.stringify(data, null, 2)}` }],
        structuredContent: data,
      };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_stash", {
    title: "Delete Stash Entry",
    description: `Delete a stash entry.
Args: username ("me" or Ravelry username), id (stash entry ID)
Returns: the deleted stash record`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Stash entry ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ stash: StashEntry }>(
        `/people/${params.username}/stash/${params.id}.json`);
      const s = data.stash;
      return { content: [{ type: "text", text: `Successfully deleted stash entry: ${s.name} (ID: ${s.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_search_stash", {
    title: "Search Stash",
    description: `Search community stash entries across all Ravelry users.
Args: query, page, page_size, sort ("best"|"created"|"updated"), yarn_id
Returns: list of stash entries with all fields`,
    inputSchema: z.object({
      query: z.string().optional().describe("Search text"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      sort: z.enum(["best", "created", "updated"]).optional(),
      yarn_id: z.number().int().optional().describe("Filter by yarn ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ stashes: StashEntry[]; paginator: Paginator }>(
        "/stash/search.json", { params });
      const stashes = data.stashes ?? [];
      const text = stashes.length
        ? `## Stash Search (${data.paginator.results} results)\n\n` +
        stashes.map((s, i) =>
          `${i + 1}. **${s.name}** by ${s.user?.username ?? "unknown"} — ${s.yarn?.name ?? "?"} ${s.colorway_name ? `(${s.colorway_name})` : ""}${s.packs?.length ? ` | packs: [${s.packs.map(p => p.id).filter(Boolean).join(", ")}]` : ""}`
        ).join("\n")
        : "No stash entries found.";
      return { content: [{ type: "text", text }], structuredContent: { stashes, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_unified_stash", {
    title: "Get Unified Stash",
    description: `List a user's stash with yarn details unified (combines stash entries with their yarn data).
Args: username ("me" or Ravelry username), page, page_size, status, query
Returns: unified stash entries with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      ...pageParams,
      status: z.enum(["stashed", "used", "gifted", "sold", "traded"]).optional(),
      query: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ stash: StashEntry[]; paginator: Paginator }>(
        `/people/${params.username}/stash/unified/list.json`,
        { params: { page: params.page, page_size: params.page_size, status: params.status, query: params.query } });
      const stash = data.stash ?? [];
      const text = stash.length
        ? `## ${params.username}'s Unified Stash (${data.paginator.results} entries)\n\n` +
        stash.map((s, i) => `${i + 1}. **${s.name}** — ${s.yarn?.name ?? "?"} ${s.colorway_name ? `(${s.colorway_name})` : ""}${s.packs?.length ? ` | packs: [${s.packs.map(p => p.id).filter(Boolean).join(", ")}]` : ""}`).join("\n")
        : `${params.username}'s stash is empty.`;
      return { content: [{ type: "text", text }], structuredContent: { stash, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── PACKS (continued) ─────────────────────────────────────────────────────
  server.registerTool("ravelry_show_pack", {
    title: "Get Pack Details",
    description: `Get full details for a single pack (yarn allocation).
Args: pack_id (integer)
Returns all API fields: id, stash_id, project_id, yarn_id, personal_name, colorway, color_family_id, dye_lot, skeins, shop_id, shop_name, grams_per_skein, meters_per_skein, ounces_per_skein, total_grams, total_meters, total_ounces, total_yards`,
    inputSchema: z.object({
      pack_id: z.number().int().describe("Pack ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ pack: Pack }>(`/packs/${params.pack_id}.json`);
      const p = data.pack;
      const lines = [
        `## Pack (ID: ${p.id})`,
        p.personal_name ? `**Name:** ${p.personal_name}` : "",
        p.colorway ? `**Colorway:** ${p.colorway}` : "",
        p.dye_lot ? `**Dye lot:** ${p.dye_lot}` : "",
        p.skeins !== undefined ? `**Skeins:** ${p.skeins}` : "",
        p.total_yards !== undefined ? `**Total yards:** ${p.total_yards}` : "",
        p.total_grams !== undefined ? `**Total grams:** ${p.total_grams}` : "",
        p.shop_name ? `**Shop:** ${p.shop_name}` : "",
        p.stash_id ? `**Stash ID:** ${p.stash_id}` : "",
        p.project_id ? `**Project ID:** ${p.project_id}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_pack", {
    title: "Update Yarn Pack",
    description: `Update a pack (yarn allocation) by ID.
Args: pack_id (integer), plus any fields to update.
Updatable fields: yarn_id, skeins, colorway, dye_lot, total_grams, total_yards, total_meters, total_ounces, shop_id, shop_name, personal_name, stash_id, project_id
Returns: updated pack record with all fields`,
    inputSchema: z.object({
      pack_id: z.number().int().describe("Pack ID to update"),
      yarn_id: z.number().int().optional(),
      skeins: z.union([z.string(), z.number()]).optional(),
      colorway: z.string().optional(),
      dye_lot: z.string().optional(),
      total_grams: z.number().optional(),
      total_yards: z.number().optional(),
      total_meters: z.number().optional(),
      total_ounces: z.number().optional(),
      shop_id: z.number().int().optional(),
      shop_name: z.string().optional(),
      personal_name: z.string().optional(),
      stash_id: z.number().int().optional(),
      project_id: z.number().int().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { pack_id, ...dataParams } = params;
      const { data } = await client.put<{ pack: Pack }>(`/packs/${pack_id}.json`, { pack: dataParams });
      const p = data.pack;
      return { content: [{ type: "text", text: `Successfully updated pack (ID: ${p.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_pack", {
    title: "Delete Yarn Pack",
    description: `Delete a pack (yarn allocation) by ID.
Args: pack_id (integer)
Returns: the deleted pack record`,
    inputSchema: z.object({
      pack_id: z.number().int().describe("Pack ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ pack: Pack }>(`/packs/${params.pack_id}.json`);
      const p = data.pack;
      return { content: [{ type: "text", text: `Successfully deleted pack (ID: ${p.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── PROJECTS (continued) ──────────────────────────────────────────────────
  server.registerTool("ravelry_create_project", {
    title: "Create Project",
    description: `Create a new project for a user.
Args:
  - username: "me" or Ravelry username
  - name: project name (required)
  - pattern_id: ID of the pattern used (optional)
  - status_id: 0 (no status), 1 (in progress), 2 (finished), 3 (hibernating), 4 (frogged)
  - started: start date (YYYY-MM-DD)
  - completed: completion date (YYYY-MM-DD)
  - craft_id: 1 (knitting), 2 (crochet), etc.
  - notes: project notes
  - size: size made
  - gauge: gauge achieved
  - rating: 1-5 rating
  - made_for: who project is for
  - tag_names: array of tag strings
Returns: newly created project with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      name: z.string().describe("Project name"),
      pattern_id: z.number().int().optional(),
      status_id: z.number().int().optional(),
      started: z.string().optional().describe("YYYY-MM-DD"),
      completed: z.string().optional().describe("YYYY-MM-DD"),
      craft_id: z.number().int().optional(),
      notes: z.string().optional(),
      size: z.string().optional(),
      gauge: z.number().optional(),
      rating: z.number().int().min(0).max(5).optional(),
      made_for: z.string().optional(),
      tag_names: z.array(z.string()).optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...dataParams } = params;
      const { data } = await client.post<{ project: Project }>(
        `/projects/${username}/create.json`, dataParams);
      const p = data.project;
      return { content: [{ type: "text", text: `Successfully created project: ${p.name} (ID: ${p.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_project", {
    title: "Update Project",
    description: `Update an existing project.
Args: username ("me" or Ravelry username), id (project ID), plus any fields to update.
Updatable fields: name, pattern_id, status_id, started, completed, craft_id, notes, size, gauge, rating, made_for, tag_names
Returns: updated project record with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Project ID"),
      name: z.string().optional(),
      pattern_id: z.number().int().optional(),
      status_id: z.number().int().optional(),
      started: z.string().optional().describe("YYYY-MM-DD"),
      completed: z.string().optional().describe("YYYY-MM-DD"),
      craft_id: z.number().int().optional(),
      notes: z.string().optional(),
      size: z.string().optional(),
      gauge: z.number().optional(),
      rating: z.number().int().min(0).max(5).optional(),
      made_for: z.string().optional(),
      tag_names: z.array(z.string()).optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, ...dataParams } = params;
      const { data } = await client.post<{ project: Project }>(
        `/projects/${username}/${id}.json`, dataParams);
      const p = data.project;
      return { content: [{ type: "text", text: `Successfully updated project: ${p.name} (ID: ${p.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_project", {
    title: "Delete Project",
    description: `Delete a project.
Args: username ("me" or Ravelry username), id (project ID)
Returns: the deleted project record`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Project ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ project: Project }>(
        `/projects/${params.username}/${params.id}.json`);
      const p = data.project;
      return { content: [{ type: "text", text: `Successfully deleted project: ${p.name} (ID: ${p.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_search_projects", {
    title: "Search Projects",
    description: `Search community projects across all Ravelry users.
Args: query, page, page_size, sort ("best"|"created"|"completed"|"progress"), status ("finished"|"inprogress"|"hibernating"|"frogged"), craft ("knitting"|"crochet")
Returns: list of projects with all fields`,
    inputSchema: z.object({
      query: z.string().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      sort: z.enum(["best", "created", "completed", "progress"]).optional(),
      status: z.enum(["finished", "inprogress", "hibernating", "frogged"]).optional(),
      craft: z.enum(["knitting", "crochet"]).optional(),
      pattern_id: z.number().int().optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ projects: Project[]; paginator: Paginator }>(
        "/projects/search.json", { params });
      const projects = data.projects ?? [];
      const text = projects.length
        ? `## Project Search (${data.paginator.results} results)\n\n` +
        projects.map((p, i) =>
          `${i + 1}. **${p.name}** by ${p.user?.username ?? "unknown"} — ${p.status?.name ?? "unknown"}`
        ).join("\n")
        : "No projects found.";
      return { content: [{ type: "text", text }], structuredContent: { projects, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── QUEUE (continued) ─────────────────────────────────────────────────────
  server.registerTool("ravelry_show_queue_entry", {
    title: "Get Queue Entry",
    description: `Get full details for a single queue entry.
Args: username ("me" or Ravelry username), id (queue entry ID)
Returns all API fields: id, name, sort_order, tag_names, created_at, pattern, personal_attributes, best_photo`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Queue entry ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ queued_project?: QueueEntry; queued?: QueueEntry }>(
        `/people/${params.username}/queue/${params.id}.json`);
      const q = (data.queued_project ?? data.queued) as QueueEntry & Record<string, unknown>;
      const lines = [
        `## Queue Entry: ${q.name ?? (q as any).pattern_name ?? q.pattern?.name ?? "Unnamed"}`,
        q.pattern ? `**Pattern:** ${q.pattern.name}` : ((q as any).pattern_name ? `**Pattern:** ${(q as any).pattern_name}` : ""),
        q.sort_order !== undefined ? `**Position:** ${q.sort_order}` : "",
        q.tag_names?.length ? `**Tags:** ${q.tag_names.join(", ")}` : "",
        q.created_at ? `**Added:** ${q.created_at}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_queue_entry", {
    title: "Create Queue Entry",
    description: `Add a pattern to a user's queue.
Args:
  - username: "me" or Ravelry username
  - pattern_id: Ravelry pattern ID (required)
  - name: custom name for the queue entry (optional)
  - tag_list: space-delimited tags
Returns: newly created queue entry with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      pattern_id: z.number().int().describe("Pattern ID to queue"),
      name: z.string().optional(),
      tag_list: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...dataParams } = params;
      const { data } = await client.post<{ queued: QueueEntry }>(
        `/people/${username}/queue/create.json`, dataParams);
      const q = data.queued;
      return { content: [{ type: "text", text: `Successfully added to queue: ${q.name ?? q.pattern?.name ?? "entry"} (ID: ${q.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_queue_entry", {
    title: "Update Queue Entry",
    description: `Update a queue entry.
Args: username ("me" or Ravelry username), id (queue entry ID), plus fields to update.
Updatable fields: name, tag_list
Returns: updated queue entry with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Queue entry ID"),
      name: z.string().optional(),
      tag_list: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, ...dataParams } = params;
      const { data } = await client.post<{ queued: QueueEntry }>(
        `/people/${username}/queue/${id}/update.json`, dataParams);
      const q = data.queued;
      return { content: [{ type: "text", text: `Successfully updated queue entry (ID: ${q.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_queue_entry", {
    title: "Delete Queue Entry",
    description: `Remove a pattern from a user's queue.
Args: username ("me" or Ravelry username), id (queue entry ID)
Returns: the deleted queue entry`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Queue entry ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ queued: QueueEntry }>(
        `/people/${params.username}/queue/${params.id}.json`);
      const q = data.queued;
      return { content: [{ type: "text", text: `Successfully removed from queue (ID: ${q.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_reposition_queue_entry", {
    title: "Reposition Queue Entry",
    description: `Change the position of an entry in a user's queue.
Args: username ("me" or Ravelry username), id (queue entry ID), position (new 1-based sort position)
Returns: updated queue entry`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Queue entry ID"),
      position: z.number().int().min(1).describe("New 1-based position in queue"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, position } = params;
      const { data } = await client.post<{ queued: QueueEntry }>(
        `/people/${username}/queue/${id}/reposition.json`, { position });
      const q = data.queued;
      return { content: [{ type: "text", text: `Repositioned queue entry (ID: ${q.id}) to position ${q.sort_order}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── FAVORITES ─────────────────────────────────────────────────────────────
  server.registerTool("ravelry_get_favorites", {
    title: "Get User Favorites",
    description: `List a Ravelry user's favorited items.
Args:
  - username: "me" or Ravelry username
  - page, page_size
  - types: space-delimited filter — accepted values: project pattern yarn stash forumpost designer yarnbrand yarnshop bundle
  - query: full text search (cannot combine with tag)
  - tag: tag search (cannot combine with query)
  - deep_search: search inside text of favorited items (default false)
Returns all API fields: id, type, favorited (name, permalink), created_at, tag_names`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      ...pageParams,
      types: z.string().optional().describe("Space-delimited: project pattern yarn stash forumpost designer yarnbrand yarnshop bundle"),
      query: z.string().optional().describe("Full text search (cannot combine with tag)"),
      tag: z.string().optional().describe("Tag search (cannot combine with query)"),
      deep_search: z.boolean().optional().describe("Search inside text of favorited items"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ favorites: FavoriteEntry[]; paginator: Paginator }>(
        `/people/${params.username}/favorites/list.json`,
        { params: { page: params.page, page_size: params.page_size, types: params.types, query: params.query, tag: params.tag, deep_search: params.deep_search } });
      const favorites = data.favorites;
      const text = favorites.length
        ? `## ${params.username}'s Favorites (${data.paginator.results} total)\n\n` +
        favorites.map((f, i) => `${i + 1}. **${f.favorited?.name ?? "Unknown"}** [${f.type}]${f.tag_names?.length ? ` — ${f.tag_names.join(", ")}` : ""}`).join("\n")
        : `No favorites found for ${params.username}.`;
      return { content: [{ type: "text", text }], structuredContent: { favorites, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_show_favorite", {
    title: "Get Favorite",
    description: `Get details of a single favorited item.
Args: username ("me" or Ravelry username), id (favorite entry ID)
Returns all API fields: id, type, favorited (name, permalink), created_at, tag_names`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Favorite entry ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ bookmark?: FavoriteEntry; favorite?: FavoriteEntry }>(
        `/people/${params.username}/favorites/${params.id}.json`);
      const f = (data.bookmark ?? data.favorite) as FavoriteEntry;
      const lines = [
        `## Favorite: ${f.favorited?.name ?? "Unknown"} [${f.type}]`,
        f.tag_names?.length ? `**Tags:** ${f.tag_names.join(", ")}` : "",
        f.created_at ? `**Favorited:** ${f.created_at}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_favorite", {
    title: "Create Favorite",
    description: `Add an item to a user's favorites.
Args:
  - username: "me" or Ravelry username
  - favorited_id: ID of the item to favorite
  - type: "pattern" | "yarn" | "project" | "person"
  - tag_list: space-delimited tags (optional)
Returns: newly created favorite entry with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      favorited_id: z.number().int().describe("ID of the item to favorite"),
      type: z.enum(["pattern", "yarn", "project", "person"]).describe("Type of item to favorite"),
      tag_list: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...dataParams } = params;
      const { data } = await client.post<{ bookmark?: FavoriteEntry; favorite?: FavoriteEntry }>(
        `/people/${username}/favorites/create.json`, dataParams);
      const f = (data.bookmark ?? data.favorite) as FavoriteEntry;
      return { content: [{ type: "text", text: `Successfully added to favorites: ${f.favorited?.name ?? "item"} (ID: ${f.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_favorite", {
    title: "Update Favorite",
    description: `Update a favorited item (e.g. update tags).
Args: username ("me" or Ravelry username), id (favorite entry ID), tag_list
Returns: updated favorite entry with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Favorite entry ID"),
      tag_list: z.string().optional().describe("Space-delimited tags"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, ...dataParams } = params;
      const { data } = await client.post<{ bookmark?: FavoriteEntry; favorite?: FavoriteEntry }>(
        `/people/${username}/favorites/${id}.json`, dataParams);
      const f = (data.bookmark ?? data.favorite) as FavoriteEntry;
      return { content: [{ type: "text", text: `Successfully updated favorite (ID: ${f.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_favorite", {
    title: "Delete Favorite",
    description: `Remove an item from a user's favorites.
Args: username ("me" or Ravelry username), id (favorite entry ID)
Returns: the deleted favorite entry`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Favorite entry ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ bookmark?: FavoriteEntry; favorite?: FavoriteEntry }>(
        `/people/${params.username}/favorites/${params.id}.json`);
      const f = (data.bookmark ?? data.favorite) as FavoriteEntry;
      return { content: [{ type: "text", text: `Successfully removed from favorites (ID: ${f.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_add_favorite_to_bundle", {
    title: "Add Favorite to Bundle",
    description: `Add a favorited item to a bundle.
Args: username ("me" or Ravelry username), id (favorite entry ID), bundle_id
Returns: the bundled bookmark record`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Favorite (bookmark) entry ID"),
      bundle_id: z.number().int().describe("Bundle ID to add the favorite to"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, bundle_id } = params;
      const { data } = await client.post<{ bookmark: Record<string, unknown> }>(
        `/people/${username}/favorites/${id}/add_to_bundle.json`, { bundle_id });
      return { content: [{ type: "text", text: `Favorite added to bundle (bundle ID: ${bundle_id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_remove_favorite_from_bundle", {
    title: "Remove Favorite from Bundle",
    description: `Remove a favorited item from a bundle.
Args: username ("me" or Ravelry username), id (favorite entry ID), bundle_id
Returns: the unbundled bookmark record`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Favorite (bookmark) entry ID"),
      bundle_id: z.number().int().describe("Bundle ID to remove the favorite from"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, bundle_id } = params;
      const { data } = await client.post<{ bookmark: Record<string, unknown> }>(
        `/people/${username}/favorites/${id}/remove_from_bundle.json`, { bundle_id });
      return { content: [{ type: "text", text: `Favorite removed from bundle (bundle ID: ${bundle_id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── LIBRARY ───────────────────────────────────────────────────────────────
  server.registerTool("ravelry_search_library", {
    title: "Search Pattern Library",
    description: `Search a user's Ravelry pattern library (purchased/downloaded patterns).
Args:
  - username: "me" or Ravelry username (PDF patterns only appear when searching your own library)
  - query: full text search
  - query_type: "patterns" (search pattern text) | "tags" (search tags)
  - type: "book" | "magazine" | "booklet" | "pattern" | "pdf"
  - sort: space-delimited — title, added, published, author (append _ for descending)
  - page, page_size
Returns all fields: paginator, volumes (list of matching volumes with title, author, patterns)`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      query: z.string().optional(),
      query_type: z.enum(["patterns", "tags"]).optional(),
      type: z.enum(["book", "magazine", "booklet", "pattern", "pdf"]).optional(),
      sort: z.string().optional().describe("Sort order: title, added, published, author (append _ for descending)"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(100),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...queryParams } = params;
      const { data } = await client.get<{ volumes: Record<string, unknown>[]; paginator: Paginator }>(
        `/people/${username}/library/search.json`, { params: queryParams });
      const volumes = data.volumes ?? [];
      const text = volumes.length
        ? `## Library Search (${data.paginator.results} results)\n\n` +
          volumes.map((v, i) => `${i + 1}. **${v["title"]}**${v["author_name"] ?? v["author"] ? ` by ${v["author_name"] ?? v["author"]}` : ""}`).join("\n")
        : "No library items found.";
      return { content: [{ type: "text", text }], structuredContent: { volumes, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── FIBER STASH ───────────────────────────────────────────────────────────
  server.registerTool("ravelry_create_fiber", {
    title: "Create Fiber Stash Entry",
    description: `Add a new fiber stash entry (raw fiber, roving, etc.) for a user.
Args:
  - username: "me" or Ravelry username
  - fiber_type_id: Ravelry fiber type ID (optional)
  - dye_lot, colorway_name, weight_grams, notes, location, tag_list
Returns: newly created fiber_stash record with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      fiber_type_id: z.number().int().optional(),
      dye_lot: z.string().optional(),
      colorway_name: z.string().optional(),
      weight_grams: z.number().optional(),
      notes: z.string().optional(),
      location: z.string().optional(),
      tag_list: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...body } = params;
      const { data } = await client.post<{ fiber_stash: Record<string, unknown> }>(
        `/people/${username}/fiber/create.json`, body);
      const f = data.fiber_stash;
      return { content: [{ type: "text", text: `Fiber stash entry created (ID: ${f["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_show_fiber", {
    title: "Get Fiber Stash Entry",
    description: `Get full details for a single fiber stash entry.
Args: username ("me" or Ravelry username), id (fiber stash ID)
Returns all API fields: id, fiber_type, colorway_name, dye_lot, weight_grams, location, notes, tag_names, photos, user, created_at, updated_at`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Fiber stash ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ fiber_stash: Record<string, unknown>; user: Record<string, unknown> }>(
        `/people/${params.username}/fiber/${params.id}.json`);
      const f = data.fiber_stash;
      const lines = [
        `## Fiber Stash (ID: ${f["id"]})`,
        f["colorway_name"] ? `**Colorway:** ${f["colorway_name"]}` : "",
        f["dye_lot"] ? `**Dye lot:** ${f["dye_lot"]}` : "",
        f["weight_grams"] !== undefined ? `**Weight:** ${f["weight_grams"]}g` : "",
        f["location"] ? `**Location:** ${f["location"]}` : "",
        f["notes"] ? `**Notes:** ${f["notes"]}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_fiber", {
    title: "Update Fiber Stash Entry",
    description: `Update an existing fiber stash entry.
Args: username ("me" or Ravelry username), id (fiber stash ID), plus any fields to update
Returns: updated fiber_stash record with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Fiber stash ID"),
      fiber_type_id: z.number().int().optional(),
      dye_lot: z.string().optional(),
      colorway_name: z.string().optional(),
      weight_grams: z.number().optional(),
      notes: z.string().optional(),
      location: z.string().optional(),
      tag_list: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, ...body } = params;
      const { data } = await client.post<{ fiber_stash: Record<string, unknown> }>(
        `/people/${username}/fiber/${id}.json`, body);
      const f = data.fiber_stash;
      return { content: [{ type: "text", text: `Fiber stash entry updated (ID: ${f["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_fiber", {
    title: "Delete Fiber Stash Entry",
    description: `Permanently delete a fiber stash entry.
Args: username ("me" or Ravelry username), id (fiber stash ID)
Returns: the deleted fiber_stash record`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Fiber stash ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ fiber_stash: Record<string, unknown> }>(
        `/people/${params.username}/fiber/${params.id}.json`);
      const f = data.fiber_stash;
      return { content: [{ type: "text", text: `Fiber stash entry deleted (ID: ${f["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── BUNDLES ───────────────────────────────────────────────────────────────
  server.registerTool("ravelry_list_bundles", {
    title: "List Bundles",
    description: `Get a user's bundles (curated collections of favorites).
Args:
  - username: "me" or Ravelry username
  - owner_types: space-delimited — designer, group, personal (defaults to all)
  - query: search query for bundles
  - page, page_size
Returns all API fields: id, name, notes, type, favorites_count, created_at, first_photo`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      owner_types: z.string().optional().describe("Space-delimited: designer group personal"),
      query: z.string().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(25),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...queryParams } = params;
      const { data } = await client.get<{ bundles: Record<string, unknown>[]; paginator: Paginator }>(
        `/people/${username}/bundles/list.json`, { params: queryParams });
      const bundles = data.bundles ?? [];
      const text = bundles.length
        ? `## ${username}'s Bundles (${data.paginator.results})\n\n` +
          bundles.map((b, i) => `${i + 1}. **${b["name"]}** — ${(b["bundled_items_count"] as number) ?? b["favorites_count"] ?? 0} items`).join("\n")
        : "No bundles found.";
      return { content: [{ type: "text", text }], structuredContent: { bundles, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_show_bundle", {
    title: "Get Bundle",
    description: `Get full details for a single bundle.
Args: username ("me" or Ravelry username), id (bundle ID)
Returns all API fields: id, name, notes, type, favorites_count, created_at, first_photo`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Bundle ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ bundle: Record<string, unknown> }>(
        `/people/${params.username}/bundles/${params.id}.json`);
      const b = data.bundle;
      const lines = [
        `## Bundle: ${b["name"]} (ID: ${b["id"]})`,
        b["notes"] ? `**Notes:** ${b["notes"]}` : "",
        (b["bundled_items_count"] as number | undefined) !== undefined ? `**Items:** ${b["bundled_items_count"]}` : b["favorites_count"] !== undefined ? `**Items:** ${b["favorites_count"]}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_bundle", {
    title: "Create Bundle",
    description: `Create a new bundle (curated collection of favorites).
Args: username ("me" or Ravelry username), name (required), notes (optional)
Returns: newly created bundle with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      name: z.string().describe("Bundle name"),
      notes: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...body } = params;
      const { data } = await client.post<{ bundle: Record<string, unknown> }>(
        `/people/${username}/bundles/create.json`, body);
      const b = data.bundle;
      return { content: [{ type: "text", text: `Bundle created: ${b["name"]} (ID: ${b["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_bundle", {
    title: "Update Bundle",
    description: `Update an existing bundle's name or notes.
Args: username ("me" or Ravelry username), id (bundle ID), name, notes
Returns: updated bundle with all fields`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Bundle ID"),
      name: z.string().optional(),
      notes: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, id, ...body } = params;
      const { data } = await client.post<{ bundle: Record<string, unknown> }>(
        `/people/${username}/bundles/${id}.json`, body);
      const b = data.bundle;
      return { content: [{ type: "text", text: `Bundle updated: ${b["name"]} (ID: ${b["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_bundle", {
    title: "Delete Bundle",
    description: `Delete a bundle.
Args: username ("me" or Ravelry username), id (bundle ID)
Returns: the deleted bundle record`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      id: z.number().int().describe("Bundle ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ bundle: Record<string, unknown> }>(
        `/people/${params.username}/bundles/${params.id}.json`);
      const b = data.bundle;
      return { content: [{ type: "text", text: `Bundle deleted: ${b["name"]} (ID: ${b["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── BUNDLED ITEMS ─────────────────────────────────────────────────────────
  server.registerTool("ravelry_show_bundled_item", {
    title: "Get Bundled Item",
    description: `Get a single bundled item by its ID.
Args: bundled_item_id (integer)
Returns all API fields: bundled_item (full), item (the associated object)`,
    inputSchema: z.object({
      bundled_item_id: z.number().int().describe("Bundled item ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ bundled_item: Record<string, unknown>; item: Record<string, unknown> }>(
        `/bundled_items/${params.bundled_item_id}.json`);
      return { content: [{ type: "text", text: `Bundled item ID: ${params.bundled_item_id}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_bundled_item", {
    title: "Delete Bundled Item",
    description: `Remove a bundled item from its bundle.
Args: bundled_item_id (integer)
Returns: the deleted bundled_item record`,
    inputSchema: z.object({
      bundled_item_id: z.number().int().describe("Bundled item ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ item: Record<string, unknown> }>(
        `/bundled_items/${params.bundled_item_id}.json`);
      return { content: [{ type: "text", text: `Bundled item deleted (ID: ${params.bundled_item_id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
