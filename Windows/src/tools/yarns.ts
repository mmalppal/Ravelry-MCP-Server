import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";
import { MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE } from "../constants.js";
import type { YarnSummary, YarnDetail, Paginator } from "../types.js";

export function registerYarnTools(server: McpServer, client: AxiosInstance): void {
  server.registerTool("ravelry_search_yarns", {
    title: "Search Ravelry Yarns",
    description: `Search the Ravelry yarn database.
Args:
  - query: text search (yarn name, brand)
  - page, page_size: pagination
  - weight: "lace" | "fingering" | "sport" | "dk" | "worsted" | "bulky" | "super_bulky"
  - fiber: fiber type permalink e.g. "wool", "alpaca", "cotton", "silk"
  - sort: "best" | "rating" | "projects" | "recently-added"
  - discontinued: include discontinued yarns (boolean)
Returns: { yarns: [{ id, name, brand, weight, rating, projects_count, ravelry_url }], paginator }`,
    inputSchema: z.object({
      query: z.string().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      weight: z.string().optional(),
      fiber: z.string().optional(),
      sort: z.enum(["best", "rating", "projects", "recently-added"]).optional(),
      discontinued: z.boolean().optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ yarns: YarnSummary[]; paginator: Paginator }>(
        "/yarns/search.json", { params });
      const yarns = data.yarns.map((y) => ({
        id: y.id, name: y.name, permalink: y.permalink,
        brand: y.yarn_company?.name, weight: y.yarn_weight?.name,
        rating: y.rating_average?.toFixed(2), projects_count: y.projects_count,
        ravelry_url: `https://www.ravelry.com/yarns/library/${y.permalink}`,
      }));
      const text = yarns.length
        ? `## Yarn Search (${data.paginator.results} results)\n\n` +
          yarns.map((y, i) => `${i + 1}. **${y.name}** by ${y.brand ?? "Unknown"} | ${y.weight ?? "?"} | ⭐ ${y.rating ?? "N/A"}`).join("\n")
        : "No yarns found.";
      return { content: [{ type: "text", text }], structuredContent: { yarns, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_yarn", {
    title: "Get Yarn Details",
    description: `Get full details for a Ravelry yarn by ID or permalink.
Args: id (number) OR permalink (string) — provide one.
Returns: Full yarn details including brand, fibers, weight, yardage, gauge, ratings, stash count.`,
    inputSchema: z.object({
      id: z.number().int().optional(),
      permalink: z.string().optional(),
    }).strict().refine((d) => d.id !== undefined || d.permalink !== undefined, {
      message: "Provide either 'id' or 'permalink'",
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const id = params.id ?? params.permalink;
      const { data } = await client.get<{ yarn: YarnDetail }>(`/yarns/${id}.json`);
      const y = data.yarn;
      const output = {
        id: y.id, name: y.name, permalink: y.permalink,
        ravelry_url: `https://www.ravelry.com/yarns/library/${y.permalink}`,
        brand: y.yarn_company?.name, weight: y.yarn_weight?.name,
        fibers: y.yarn_fibers?.map((f) => `${f.percentage ? `${f.percentage}% ` : ""}${f.fiber_type.name}`),
        grams: y.grams,
        yardage: y.min_yardage !== undefined
          ? `${y.min_yardage}${y.max_yardage && y.max_yardage !== y.min_yardage ? `–${y.max_yardage}` : ""} yards`
          : undefined,
        discontinued: y.discontinued,
        rating: y.rating_average ? `${y.rating_average.toFixed(2)} (${y.rating_count} votes)` : undefined,
        projects_count: y.projects_count, stash_count: y.stash_count,
        thumbnail: y.photos?.[0]?.small_url,
      };
      const lines = [
        `## ${y.name}`, `**Brand:** ${output.brand ?? "Unknown"}`,
        `**URL:** ${output.ravelry_url}`,
        output.weight ? `**Weight:** ${output.weight}` : "",
        output.fibers?.length ? `**Fibers:** ${output.fibers.join(", ")}` : "",
        output.grams ? `**Skein weight:** ${output.grams}g` : "",
        output.yardage ? `**Yardage:** ${output.yardage}` : "",
        output.discontinued ? "**Status:** Discontinued" : "",
        output.rating ? `**Rating:** ${output.rating}` : "",
        output.projects_count !== undefined ? `**Projects:** ${output.projects_count}` : "",
        output.stash_count !== undefined ? `**Stashes:** ${output.stash_count}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
