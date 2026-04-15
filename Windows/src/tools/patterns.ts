import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";
import { MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE } from "../constants.js";
import type { PatternSummary, PatternDetail, Paginator } from "../types.js";

export function registerPatternTools(server: McpServer, client: AxiosInstance): void {
  server.registerTool("ravelry_search_patterns", {
    title: "Search Ravelry Patterns",
    description: `Search the Ravelry pattern database with rich filtering.
Args:
  - query: text search
  - page, page_size: pagination
  - craft: "knitting" | "crochet"
  - weight: "fingering" | "dk" | "worsted" | "bulky" | etc.
  - availability: "free" | "ravelry" | "purchase"
  - fit: "adult" | "baby" | "child" | "pet"
  - pc: pattern category permalink, e.g. "socks", "cardigan", "mittens"
  - sort: "best" | "recently-added" | "popularity" | "rating" | "projects"
  - language: "en" | "de" | "fr" | etc.
Returns: { patterns: [{ id, name, permalink, free, designer, ravelry_url }], paginator }`,
    inputSchema: z.object({
      query: z.string().optional().describe("Text search query"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      craft: z.enum(["knitting", "crochet"]).optional(),
      weight: z.string().optional().describe("Yarn weight slug"),
      availability: z.enum(["free", "ravelry", "purchase"]).optional(),
      fit: z.string().optional().describe("e.g. adult, baby, child, pet"),
      pc: z.string().optional().describe("Pattern category permalink"),
      sort: z.enum(["best", "recently-added", "popularity", "rating", "projects"]).optional(),
      language: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ patterns: PatternSummary[]; paginator: Paginator }>(
        "/patterns/search.json", { params });
      const patterns = data.patterns.map((p) => ({
        id: p.id, name: p.name, permalink: p.permalink, free: p.free,
        designer: p.designer?.name ?? "Unknown",
        ravelry_url: `https://www.ravelry.com/patterns/library/${p.permalink}`,
      }));
      const output = { patterns, paginator: data.paginator };
      const text = patterns.length
        ? `## Pattern Search (${data.paginator.results} results)\n\n` +
          patterns.map((p, i) => `${i + 1}. **${p.name}** by ${p.designer} | ${p.free ? "Free" : "Paid"}\n   ${p.ravelry_url}`).join("\n")
        : "No patterns found.";
      return { content: [{ type: "text", text }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_pattern", {
    title: "Get Pattern Details",
    description: `Get full details for a Ravelry pattern by ID or permalink.
Args: id (number) OR permalink (string) — provide one.
Returns: Full pattern with designer, weight, needle sizes, gauge, ratings, yardage, sources, photos.`,
    inputSchema: z.object({
      id: z.number().int().optional().describe("Numeric pattern ID"),
      permalink: z.string().optional().describe("Pattern permalink slug"),
    }).strict().refine((d) => d.id !== undefined || d.permalink !== undefined, {
      message: "Provide either 'id' or 'permalink'",
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const id = params.id ?? params.permalink;
      const { data } = await client.get<{ pattern: PatternDetail }>(`/patterns/${id}.json`);
      const p = data.pattern;
      const output = {
        id: p.id, name: p.name, permalink: p.permalink,
        ravelry_url: `https://www.ravelry.com/patterns/library/${p.permalink}`,
        free: p.free, price: p.price ? `${p.currency_symbol ?? ""}${p.price}` : undefined,
        designer: p.designer, craft: p.craft?.name,
        categories: p.pattern_categories?.map((c) => c.name),
        yarn_weight: p.yarn_weight?.name,
        needle_sizes: p.pattern_needle_sizes?.map((n) => n.us ? `US ${n.us}` : `${n.metric}mm`),
        yardage: p.yardage ? `${p.yardage}${p.yardage_max ? `–${p.yardage_max}` : ""} yards` : undefined,
        gauge: p.gauge, sizes_available: p.sizes_available,
        difficulty: p.difficulty_average?.toFixed(1),
        rating: p.rating_average ? `${p.rating_average.toFixed(2)} (${p.rating_count} votes)` : undefined,
        favorites_count: p.favorites_count, projects_count: p.projects_count,
        queued_projects_count: p.queued_projects_count, published: p.published,
        pdf_url: p.pdf_url,
        sources: p.pattern_sources?.map((s) => ({ name: s.name, url: s.url })),
        thumbnail: p.photos?.[0]?.small_url,
      };
      const lines = [
        `## ${p.name}`,
        `**URL:** ${output.ravelry_url}`,
        output.designer ? `**Designer:** ${output.designer.name}` : "",
        output.craft ? `**Craft:** ${output.craft}` : "",
        output.categories?.length ? `**Categories:** ${output.categories.join(", ")}` : "",
        output.yarn_weight ? `**Yarn Weight:** ${output.yarn_weight}` : "",
        output.needle_sizes?.length ? `**Needles:** ${output.needle_sizes.join(", ")}` : "",
        output.yardage ? `**Yardage:** ${output.yardage}` : "",
        output.gauge ? `**Gauge:** ${output.gauge}` : "",
        output.sizes_available ? `**Sizes:** ${output.sizes_available}` : "",
        output.difficulty ? `**Difficulty:** ${output.difficulty}/10` : "",
        output.rating ? `**Rating:** ${output.rating}` : "",
        output.favorites_count !== undefined ? `**Favorites:** ${output.favorites_count}` : "",
        output.projects_count !== undefined ? `**Projects:** ${output.projects_count}` : "",
        output.published ? `**Published:** ${output.published}` : "",
        output.free ? "**Availability:** Free" : output.price ? `**Price:** ${output.price}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
