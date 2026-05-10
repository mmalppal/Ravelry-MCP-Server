import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";

export function registerUserTools(server: McpServer, client: AxiosInstance): void {
  server.registerTool("ravelry_get_current_user", {
    title: "Get Current Ravelry User",
    description: `Get info about the authenticated Ravelry user. Use this first to confirm auth works and discover your username for other calls.
Returns all API fields for the current user object.`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ user: Record<string, unknown> }>("/current_user.json");
      const u = data.user;
      // Pass through all raw API fields, augmented with a convenience profile_url
      const output = {
        ...u,
        profile_url: `https://www.ravelry.com/people/${u["username"]}`,
      };
      const text = [
        `## Current Ravelry User`,
        `**Username:** ${u["username"]}`,
        u["first_name"] ? `**Name:** ${u["first_name"]} ${u["last_name"] ?? ""}`.trim() : "",
        `**Profile:** https://www.ravelry.com/people/${u["username"]}`,
      ].filter(Boolean).join("\n");
      return { content: [{ type: "text", text }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_search_people", {
    title: "Search Ravelry People",
    description: `Search for Ravelry users by username.
Args: query (string), page, page_size
Returns all API fields for each user, augmented with a convenience profile_url.`,
    inputSchema: z.object({
      query: z.string().min(1).describe("Search query"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(100).default(20),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ people: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/people/search.json", { params });
      // Pass through all raw API fields, augmented with a convenience profile_url
      const people = (data.people ?? []).map((p) => ({
        ...p,
        profile_url: `https://www.ravelry.com/people/${p["username"]}`,
      }));
      const text = data.people?.length
        ? `## People Search\n\n` + (data.people ?? []).map((p, i) => `${i + 1}. **${p["username"]}**${p["location"] ? ` — ${p["location"]}` : ""}`).join("\n")
        : "No people found.";
      return { content: [{ type: "text", text }], structuredContent: { people, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_person", {
    title: "Get Person Profile",
    description: `Get profile details for a specific Ravelry user by username.
Args: username (Ravelry username, or "me")
Returns all API fields for the user object: id, username, first_name, last_name, location, about, photo_url, small_photo_url, large_photo_url, profile_url, favorites_count, projects_count, patterns_count, stash_count, forum_posts_count, following_count, followers_count`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ user: Record<string, unknown> }>(
        `/people/${params.username}.json`);
      const u = data.user;
      const output = {
        ...u,
        profile_url: `https://www.ravelry.com/people/${u["username"]}`,
      };
      const lines = [
        `## ${u["username"]}`,
        u["first_name"] ? `**Name:** ${u["first_name"]} ${u["last_name"] ?? ""}`.trim() : "",
        u["location"] ? `**Location:** ${u["location"]}` : "",
        u["about"] ? `**About:** ${u["about"]}` : "",
        `**Profile:** https://www.ravelry.com/people/${u["username"]}`,
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_needles", {
    title: "Get User Needles",
    description: `List a user's needle inventory.
Args: username ("me" or Ravelry username)
Returns all API fields: id, name, needle_type, needle_size, size_metric, length, cable_length, manufacturer, notes, quantity`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ needles: Record<string, unknown>[] }>(
        `/people/${params.username}/needles/list.json`);
      const needles = data.needles ?? [];
      const text = needles.length
        ? `## ${params.username}'s Needles (${needles.length})\n\n` +
          needles.map((n, i) =>
            `${i + 1}. **${n["name"] ?? n["needle_size"] ?? "Unknown"}** — ${n["needle_type"] ?? ""}${n["size_metric"] ? ` ${n["size_metric"]}mm` : ""}`
          ).join("\n")
        : `No needles found for ${params.username}.`;
      return { content: [{ type: "text", text }], structuredContent: { needles } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_needle_sizes", {
    title: "Get Needle Sizes",
    description: `List all Ravelry needle sizes with US/metric mappings.
Returns all API fields: id, us, us_steel, metric, name, knitting_needle, crochet_hook`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ needle_sizes: Record<string, unknown>[] }>("/needles/sizes.json");
      const sizes = data.needle_sizes ?? [];
      const text = `## Needle Sizes (${sizes.length} total)\n\n` +
        sizes.map((s) => `- **${s["name"] ?? s["metric"]}**: US ${s["us"] ?? "—"}, ${s["metric"] ?? "—"}mm`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { needle_sizes: sizes } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_needle_types", {
    title: "Get Needle Types",
    description: `List all Ravelry needle types (straight, circular, dpn, etc).
Returns all API fields: id, name, permalink`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ needle_types: Record<string, unknown>[] }>("/needles/types.json");
      const types = data.needle_types ?? [];
      const text = `## Needle Types\n\n` +
        types.map((t) => `- **${t["name"]}** (${t["permalink"]})`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { needle_types: types } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
