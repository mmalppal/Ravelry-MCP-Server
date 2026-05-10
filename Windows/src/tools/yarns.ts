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
  - colorway: search for yarns available in a specific colorway
  - availability: filter by availability status
Returns all API fields: certified_organic, discontinued, first_photo, gauge_divisor, grams, id, machine_washable, max_gauge, min_gauge, name, organic, permalink, personal_attributes, rating_average, rating_count, rating_total, texture, thread_size, wpi, yardage, yarn_company_name, yarn_weight`,
    inputSchema: z.object({
      query: z.string().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      weight: z.string().optional(),
      fiber: z.string().optional(),
      sort: z.enum(["best", "rating", "projects", "recently-added"]).optional(),
      discontinued: z.boolean().optional(),
      colorway: z.string().optional(),
      availability: z.string().optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ yarns: YarnSummary[]; paginator: Paginator }>(
        "/yarns/search.json", { params });
      // Pass through all raw API fields, augmented with a convenience ravelry_url
      const yarns = data.yarns.map((y) => ({
        ...y,
        ravelry_url: `https://www.ravelry.com/yarns/library/${y.permalink}`,
      }));
      const text = yarns.length
        ? `## Yarn Search (${data.paginator.results} results)\n\n` +
          yarns.map((y, i) => `${i + 1}. **${y.name}** (ID: ${y.id}) by ${y.yarn_company_name ?? y.yarn_company?.name ?? "Unknown"} | ${y.yarn_weight?.name ?? "?"} | ⭐ ${y.rating_average?.toFixed(2) ?? "N/A"}${y.discontinued ? " *(discontinued)*" : ""}`).join("\n")
        : "No yarns found.";
      return { content: [{ type: "text", text }], structuredContent: { yarns, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_search_colorways", {
    title: "Search Yarn Colorways",
    description: `Search for colorways of a specific yarn using community stash data (the Ravelry API does not have a direct colorway search).
Args:
  - query: text search (e.g. yarn name, or colorway name like "Malabrigo Rios Azules" or just "Azules" if yarn_id is provided)
  - yarn_id: (optional) ID of the yarn to retrieve colorways for.
  - page, page_size: pagination
Returns: a list of unique colorways extracted from community stashes.`,
    inputSchema: z.object({
      query: z.string().optional(),
      yarn_id: z.number().int().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<any>("/stash/search.json", { params });
      const colorways = new Set<string>();
      for (const stash of (data.stashes || [])) {
        if (stash.colorway_name) colorways.add(stash.colorway_name);
        else if (stash.primary_pack?.colorway) colorways.add(stash.primary_pack.colorway);
      }
      const uniqueColorways = Array.from(colorways).filter(Boolean).sort();
      const text = uniqueColorways.length
        ? `## Colorways Found (via Stash Search)\n\n` +
          uniqueColorways.map((c, i) => `${i + 1}. **${c}**`).join("\n")
        : "No colorways found. Try a different query, or make sure the yarn has known colorways.";
      return { content: [{ type: "text", text }], structuredContent: { colorways: uniqueColorways, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_yarn", {
    title: "Get Yarn Details",
    description: `Get full details for a Ravelry yarn by ID or permalink.
Args: id (number) OR permalink (string) — provide one.
Returns all API fields: id, name, permalink, yarn_company_name, yarn_weight, certified_organic, organic, discontinued, machine_washable, grams, min_yardage, max_yardage, yardage, gauge_divisor, min_gauge, max_gauge, wpi, texture, thread_size, rating_average, rating_count, rating_total, projects_count, stash_count, min_needle_size, max_needle_size, min_hook_size, max_hook_size, notes, notes_html, yarn_fibers, yarn_attributes, yarn_provenance, personal_attributes, photos.`,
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
      // Pass through all raw API fields, augmented with a convenience ravelry_url
      const output = {
        ...y,
        ravelry_url: `https://www.ravelry.com/yarns/library/${y.permalink}`,
      };
      const yardageStr = y.min_yardage !== undefined
        ? `${y.min_yardage}${y.max_yardage && y.max_yardage !== y.min_yardage ? `–${y.max_yardage}` : ""} yards`
        : y.yardage ? `${y.yardage} yards` : undefined;
      const lines = [
        `## ${y.name}`,
        `**ID:** ${y.id}`,
        `**Brand:** ${y.yarn_company_name ?? y.yarn_company?.name ?? "Unknown"}`,
        `**URL:** ${output.ravelry_url}`,
        y.yarn_weight?.name ? `**Weight:** ${y.yarn_weight.name}` : "",
        y.yarn_fibers?.length ? `**Fibers:** ${y.yarn_fibers.map(f => `${f.percentage ? f.percentage + "% " : ""}${f.fiber_type.name}`).join(", ")}` : "",
        y.grams ? `**Skein weight:** ${y.grams}g` : "",
        yardageStr ? `**Yardage:** ${yardageStr}` : "",
        y.wpi ? `**WPI:** ${y.wpi}` : "",
        y.min_gauge || y.max_gauge ? `**Gauge:** ${y.min_gauge ?? "?"}–${y.max_gauge ?? "?"} sts` : "",
        y.machine_washable !== undefined ? `**Machine Washable:** ${y.machine_washable ? "Yes" : "No"}` : "",
        y.certified_organic ? "**Certified Organic:** Yes" : "",
        y.discontinued ? "**Status:** Discontinued" : "",
        y.rating_average ? `**Rating:** ${y.rating_average.toFixed(2)} (${y.rating_count} votes)` : "",
        y.projects_count !== undefined ? `**Projects:** ${y.projects_count}` : "",
        y.stash_count !== undefined ? `**Stashes:** ${y.stash_count}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: output };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_search_yarn_companies", {
    title: "Search Yarn Companies",
    description: `Search the Ravelry yarn company database.
Args: query (company name), page, page_size
Returns all API fields: id, name, permalink, url, favorites_count, yarns_count, location`,
    inputSchema: z.object({
      query: z.string().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ yarn_companies: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/yarn_companies/search.json", { params });
      const companies = data.yarn_companies ?? [];
      const text = companies.length
        ? `## Yarn Company Search (${(data.paginator as any)?.results ?? companies.length} results)\n\n` +
          companies.map((c, i) => `${i + 1}. **${c["name"]}** (ID: ${c["id"]})${c["location"] ? ` — ${c["location"]}` : ""}${c["yarns_count"] ? ` | ${c["yarns_count"]} yarns` : ""}`).join("\n")
        : "No yarn companies found.";
      return { content: [{ type: "text", text }], structuredContent: { yarn_companies: companies, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_search_shops", {
    title: "Search Yarn Shops",
    description: `Search for yarn shops on Ravelry.
Args: query (shop name or location), page, page_size, country, lat, lng, radius
Returns all API fields: id, name, url, location, address, city, state, country, phone, latitude, longitude, notes, shop_types, yarns_count, favorites_count`,
    inputSchema: z.object({
      query: z.string().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      country: z.string().optional().describe("ISO country code, e.g. 'US'"),
      lat: z.number().optional().describe("Latitude for proximity search"),
      lng: z.number().optional().describe("Longitude for proximity search"),
      radius: z.number().optional().describe("Radius in miles for proximity search"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ shops: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/shops/search.json", { params });
      const shops = data.shops ?? [];
      const text = shops.length
        ? `## Shop Search (${(data.paginator as any)?.results ?? shops.length} results)\n\n` +
          shops.map((s, i) => {
            const city = s["city"] as string | undefined;
            const state = (s["state"] as any)?.name ?? (typeof s["state"] === "string" ? s["state"] : undefined);
            const country = (s["country"] as any)?.name ?? (typeof s["country"] === "string" ? s["country"] : undefined);
            return `${i + 1}. **${s["name"]}** (ID: ${s["id"]})${city ? ` — ${city}` : ""}${state ? `, ${state}` : ""}${country ? `, ${country}` : ""}`;
          }).join("\n")
        : "No shops found.";
      return { content: [{ type: "text", text }], structuredContent: { shops, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_shop", {
    title: "Get Shop Details",
    description: `Get full details for a specific yarn shop.
Args: id (shop ID integer)
Returns all API fields: id, name, url, location, address, city, state, country, phone, latitude, longitude, notes, shop_types, yarns_count, favorites_count, photos`,
    inputSchema: z.object({
      id: z.number().int().describe("Shop ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ shop: Record<string, unknown> }>(`/shops/${params.id}.json`);
      const s = data.shop;
      const lines = [
        `## ${s["name"]} (ID: ${s["id"]})`,
        [s["city"], (s["state"] as any)?.name ?? s["state"], (s["country"] as any)?.name ?? s["country"]].filter(Boolean).join(", ") || "",
        s["address"] ? `**Address:** ${s["address"]}` : "",
        s["phone"] ? `**Phone:** ${s["phone"]}` : "",
        s["url"] ? `**Website:** ${s["url"]}` : "",
        s["notes"] ? `**Notes:** ${s["notes"]}` : "",
        s["yarns_count"] !== undefined ? `**Yarns:** ${s["yarns_count"]}` : "",
      ].filter(Boolean);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
