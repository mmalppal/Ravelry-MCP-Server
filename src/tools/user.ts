import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";

export function registerUserTools(server: McpServer, client: AxiosInstance): void {
  server.registerTool("ravelry_get_current_user", {
    title: "Get Current Ravelry User",
    description: `Get info about the authenticated Ravelry user. Use this first to confirm auth works and discover your username for other calls.
Returns: { id, username, first_name, last_name, profile_url }`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ user: Record<string, unknown> }>("/current_user.json");
      const u = data.user;
      const output = {
        id: u["id"], username: u["username"],
        first_name: u["first_name"], last_name: u["last_name"],
        small_photo_url: u["small_photo_url"],
        profile_url: `https://www.ravelry.com/people/${u["username"]}`,
      };
      const text = [`## Current Ravelry User`, `**Username:** ${output.username}`,
        output.first_name ? `**Name:** ${output.first_name} ${output.last_name ?? ""}`.trim() : "",
        `**Profile:** ${output.profile_url}`].filter(Boolean).join("\n");
      return { content: [{ type: "text", text }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_search_people", {
    title: "Search Ravelry People",
    description: `Search for Ravelry users by username.
Args: query (string), page, page_size
Returns: { people: [{ id, username, location, profile_url }], paginator }`,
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
      const people = (data.people ?? []).map((p) => ({
        id: p["id"], username: p["username"], location: p["location"],
        profile_url: `https://www.ravelry.com/people/${p["username"]}`,
      }));
      const text = people.length
        ? `## People Search\n\n` + people.map((p, i) => `${i + 1}. **${p.username}**${p.location ? ` — ${p.location}` : ""}`).join("\n")
        : "No people found.";
      return { content: [{ type: "text", text }], structuredContent: { people, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
