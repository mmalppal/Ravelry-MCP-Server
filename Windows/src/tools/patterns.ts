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
Returns all API fields: id, name, permalink, free, downloadable, designer, craft, yarn_weight, yarn_weight_description, gauge, sizes_available, yardage, yardage_max, yardage_description, price, currency, rating_average, rating_count, difficulty_average, favorites_count, projects_count, queued_projects_count, published, personal_attributes, first_photo`,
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
      // Pass through all raw API fields, augmented with a convenience ravelry_url
      const patterns = data.patterns.map((p) => ({
        ...p,
        ravelry_url: `https://www.ravelry.com/patterns/library/${p.permalink}`,
      }));
      const text = patterns.length
        ? `## Pattern Search (${data.paginator.results} results)\n\n` +
          patterns.map((p, i) => `${i + 1}. **${p.name}** by ${p.designer?.name ?? "Unknown"} | ${p.free ? "Free" : p.price ?? "Paid"} | ${p.yarn_weight?.name ?? "?"}\n   ${p.ravelry_url}`).join("\n")
        : "No patterns found.";
      return { content: [{ type: "text", text }], structuredContent: { patterns, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_pattern", {
    title: "Get Pattern Details",
    description: `Get full details for a Ravelry pattern by ID or permalink.
Args: id (number) OR permalink (string) — provide one.
Returns all API fields: id, name, permalink, url, free, downloadable, price, currency, pdf_url, pdf_in_library, designer, pattern_author, craft, pattern_categories, pattern_attributes, yarn_weight, yarn_weight_description, pattern_needle_sizes, yardage, yardage_max, yardage_description, gauge, gauge_description, gauge_divisor, gauge_pattern, gauge_repeats, row_gauge, sizes_available, difficulty_average, difficulty_count, rating_average, rating_count, favorites_count, projects_count, queued_projects_count, comments_count, published, created_at, notes, notes_html, pattern_sources, printings, download_location, packs, personal_attributes, photos.`,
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
      // Pass through all raw API fields, augmented with a convenience ravelry_url
      const output = {
        ...p,
        ravelry_url: `https://www.ravelry.com/patterns/library/${p.permalink}`,
      };
      const lines = [
        `## ${p.name}`,
        `**URL:** ${output.ravelry_url}`,
        p.designer ? `**Designer:** ${p.designer.name}` : "",
        p.craft?.name ? `**Craft:** ${p.craft.name}` : "",
        p.pattern_categories?.length ? `**Categories:** ${p.pattern_categories.map(c => c.name).join(", ")}` : "",
        p.yarn_weight?.name ? `**Yarn Weight:** ${p.yarn_weight.name}` : "",
        p.yarn_weight_description ? `**Weight Desc:** ${p.yarn_weight_description}` : "",
        p.pattern_needle_sizes ? `**Needles:** ${JSON.stringify(p.pattern_needle_sizes)}` : "",
        p.yardage ? `**Yardage:** ${p.yardage}${p.yardage_max ? `–${p.yardage_max}` : ""} yards` : "",
        p.gauge ? `**Gauge:** ${p.gauge}` : "",
        p.sizes_available ? `**Sizes:** ${p.sizes_available}` : "",
        p.difficulty_average ? `**Difficulty:** ${p.difficulty_average.toFixed(1)}/10` : "",
        p.rating_average ? `**Rating:** ${p.rating_average.toFixed(2)} (${p.rating_count} votes)` : "",
        p.favorites_count !== undefined ? `**Favorites:** ${p.favorites_count}` : "",
        p.projects_count !== undefined ? `**Projects:** ${p.projects_count}` : "",
        p.published ? `**Published:** ${p.published}` : "",
        p.free ? "**Availability:** Free" : p.price ? `**Price:** ${p.currency_symbol ?? ""}${p.price}` : "",
        p.pdf_url ? `**PDF:** ${p.pdf_url}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_designer", {
    title: "Get Designer Profile",
    description: `Get full profile details for a Ravelry designer (pattern author) by ID or permalink.
Args: id (integer or permalink string), include (optional space-delimited extras: "featured_bundles")
Returns all API fields: id, name, permalink, bio, favorites_count, patterns_count, users (linked Ravelry accounts), first_photo, featured_bundles (if requested)
Note: to search/sort a designer's patterns, use ravelry_search_patterns with the designer_link parameter set to the designer's permalink.`,
    inputSchema: z.object({
      id: z.union([z.number().int(), z.string()]).describe("Designer ID (integer) or permalink (string)"),
      include: z.string().optional().describe("Space-delimited extras: featured_bundles"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { id, ...queryParams } = params;
      const { data } = await client.get<{ pattern_author: Record<string, unknown>; featured_bundles?: Record<string, unknown>[] }>(
        `/designers/${id}.json`, { params: queryParams });
      const d = data.pattern_author;
      const output = {
        ...d,
        ravelry_url: `https://www.ravelry.com/designers/${d["permalink"]}`,
      };
      const lines = [
        `## ${d["name"]} (ID: ${d["id"]})`,
        `**Ravelry:** https://www.ravelry.com/designers/${d["permalink"]}`,
        d["bio"] ? `**Bio:** ${d["bio"]}` : "",
        d["patterns_count"] !== undefined ? `**Patterns:** ${d["patterns_count"]}` : "",
        d["favorites_count"] !== undefined ? `**Favorites:** ${d["favorites_count"]}` : "",
      ].filter(Boolean);
      return {
        content: [{ type: "text", text: lines.join("\n") }],
        structuredContent: { ...output, featured_bundles: data.featured_bundles },
      };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
