import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import axios from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";
import { createReadStream } from "fs";
import FormData from "form-data";
import { RAVELRY_API_BASE } from "../constants.js";

export function registerReferenceTools(server: McpServer, client: AxiosInstance): void {
  server.registerTool("ravelry_global_search", {
    title: "Global Search",
    description: `Search across all Ravelry content types in a single call.
Args:
  - query: search term (required)
  - limit: number of results (default 50, max 500)
  - types: optional space-delimited filter — accepted values: User PatternAuthor PatternSource Pattern YarnCompany Yarn Group Event Project Page Topic Shop
Returns for each result: title, type_name, caption, tiny_image_url, image_url, record (type, id, permalink, uri)`,
    inputSchema: z.object({
      query: z.string().min(1).describe("Search term"),
      limit: z.number().int().min(1).max(500).default(50),
      types: z.string().optional().describe("Space-delimited type filter: User PatternAuthor PatternSource Pattern YarnCompany Yarn Group Event Project Page Topic Shop"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ results: Record<string, unknown>[] }>("/search.json", { params });
      const results = data.results ?? [];
      const text = results.length
        ? `## Global Search: "${params.query}" (${results.length} results)\n\n` +
          results.map((r, i) =>
            `${i + 1}. **${r["title"]}** [${r["type_name"]}]${r["caption"] ? ` — ${r["caption"]}` : ""}`
          ).join("\n")
        : "No results found.";
      return { content: [{ type: "text", text }], structuredContent: { results } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_yarn_weights", {
    title: "Get Yarn Weights",
    description: `List all active Ravelry yarn weights with slugs and gauge ranges. Useful for building filters for yarn/pattern search.
Returns all fields: id, name, ply, wpi, knit_gauge, crochet_gauge, description, max_wpi, min_wpi, min_knit_gauge, max_knit_gauge`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ yarn_weights: Record<string, unknown>[] }>("/yarn_weights.json");
      const weights = data.yarn_weights ?? [];
      const text = `## Yarn Weights\n\n` +
        weights.map(w => `- **${w["name"]}** (ID: ${w["id"]})${w["ply"] ? ` — ${w["ply"]} ply` : ""}${w["wpi"] ? ` | ${w["wpi"]} WPI` : ""}`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { yarn_weights: weights } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_color_families", {
    title: "Get Color Families",
    description: `List all Ravelry color families used for categorizing yarn colorways and stash entries.
Returns all fields: id, name, permalink`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ color_families: Record<string, unknown>[] }>("/color_families.json");
      const families = data.color_families ?? [];
      const text = `## Color Families\n\n` +
        families.map(f => `- **${f["name"]}** (${f["permalink"]})`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { color_families: families } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_fiber_categories", {
    title: "Get Fiber Categories",
    description: `List all Ravelry fiber categories (e.g. Animal, Plant, Synthetic) with their nested fiber types.
Returns all fields: id, name, permalink, fiber_types`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ fiber_categories: Record<string, unknown>[] }>("/fiber_categories.json");
      const categories = data.fiber_categories ?? [];
      const text = `## Fiber Categories\n\n` +
        categories.map(c => `- **${c["name"]}** (${c["permalink"]})`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { fiber_categories: categories } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_fiber_attributes", {
    title: "Get Fiber Attributes",
    description: `List all Ravelry fiber attributes (e.g. soft, superwash, organic, hand-dyed). Seldom changes — cache up to 24h.
Returns all fields: id, name, permalink, description`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ fiber_attributes: Record<string, unknown>[] }>("/fiber_attributes.json");
      const attrs = data.fiber_attributes ?? [];
      const text = `## Fiber Attributes\n\n` +
        attrs.map(a => `- **${a["name"]}** (${a["permalink"]})`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { fiber_attributes: attrs } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_fiber_attribute_groups", {
    title: "Get Fiber Attribute Groups",
    description: `List all Ravelry fiber attribute groups (logical groupings of fiber attributes). Seldom changes — cache up to 24h.
Returns all fields: id, name, permalink, fiber_attributes`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ fiber_attribute_groups: Record<string, unknown>[] }>("/fiber_attribute_groups/list.json");
      const groups = data.fiber_attribute_groups ?? [];
      const text = `## Fiber Attribute Groups\n\n` +
        groups.map(g => `- **${g["name"]}**`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { fiber_attribute_groups: groups } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── UPLOAD ────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_request_upload_token", {
    title: "Request Upload Token",
    description: `Generate a one-time upload token required before uploading image files to Ravelry.
Returns: upload_token — pass this to ravelry_upload_image.
Note: each token can only be used once.`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.post<{ upload_token: string }>("/upload/request_token.json", {});
      return {
        content: [{ type: "text", text: `Upload token: ${data.upload_token}` }],
        structuredContent: data,
      };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_upload_image", {
    title: "Upload Image",
    description: `Upload one or more image files to Ravelry for use in create_photo calls.
This endpoint is NOT authenticated — it uses the upload_token from ravelry_request_upload_token instead.
Args:
  - upload_token: token from ravelry_request_upload_token (one-time use)
  - file_paths: array of absolute local file paths to upload (1–10 files, PNG/JPEG/HEIF supported, total POST ≤ 50 MB)
Returns: uploads object — keys are file0/file1/etc., each with an image_id.
Use the image_id in ravelry_create_stash_photo or other create_photo calls.`,
    inputSchema: z.object({
      upload_token: z.string().describe("One-time upload token from ravelry_request_upload_token"),
      file_paths: z.array(z.string()).min(1).max(10).describe("Absolute local file paths to upload (PNG, JPEG, or HEIF)"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const form = new FormData();
      form.append("upload_token", params.upload_token);
      params.file_paths.forEach((filePath, i) => {
        form.append(`file${i}`, createReadStream(filePath));
      });
      // Upload endpoint is NOT authenticated — no auth headers
      const uploadClient = axios.create({ baseURL: RAVELRY_API_BASE, timeout: 60000 });
      const { data } = await uploadClient.post<{ uploads: Record<string, unknown>[] }>(
        "/upload/image.json", form, { headers: form.getHeaders() });
      const uploads = data.uploads ?? [];
      const imageIds = uploads.flatMap(u => Object.values(u)).map((v: any) => v?.image_id).filter(Boolean);
      return {
        content: [{ type: "text", text: `Uploaded ${uploads.length} file(s). Image IDs: ${imageIds.join(", ")}` }],
        structuredContent: data,
      };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_upload_status", {
    title: "Get Upload Status",
    description: `Get the image IDs for files uploaded with a given upload token. Useful if your upload code does not return results directly.
Args: upload_token
Returns: uploads object — same format as ravelry_upload_image, with image_id for each file`,
    inputSchema: z.object({
      upload_token: z.string().describe("Upload token used in ravelry_upload_image"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ uploads: Record<string, unknown>[] }>(
        "/upload/image/status.json", { params: { upload_token: params.upload_token } });
      const uploads = data.uploads ?? [];
      const imageIds = uploads.flatMap(u => Object.values(u)).map((v: any) => v?.image_id).filter(Boolean);
      return {
        content: [{ type: "text", text: `Upload status — Image IDs: ${imageIds.join(", ") || "none yet"}` }],
        structuredContent: data,
      };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_photo_status", {
    title: "Get Photo Processing Status",
    description: `Check the processing status of a photo that was submitted via a create_photo endpoint (stash, project, fiber, draft, etc.).
Args: status_token — returned by the create_photo call
Returns: status ("queued" | "processing" | "complete" | "failed"), and the photo object once complete`,
    inputSchema: z.object({
      status_token: z.string().describe("Token returned by a create_photo endpoint"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<Record<string, unknown>>(
        "/photos/status.json", { params: { status_token: params.status_token } });
      // Dump the full raw response so we can see the exact shape Ravelry returns
      const status = data["status"] as string | undefined;
      const photo = data["photo"] as Record<string, unknown> | undefined;
      const text = status === "complete"
        ? `Photo processing complete (photo ID: ${photo?.["id"]})\n${JSON.stringify(data, null, 2)}`
        : `Photo status: ${status ?? "unknown"}\nFull response: ${JSON.stringify(data, null, 2)}`;
      return { content: [{ type: "text", text }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_languages", {
    title: "Get Languages",
    description: `List all languages available on Ravelry for patterns and other content.
Returns all fields: id, name, permalink, universal (true for the "Universal / no written language" entry)`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ languages: Record<string, unknown>[] }>("/languages/list.json");
      const languages = data.languages ?? [];
      const text = `## Languages\n\n` +
        languages.map(l => `- **${l["name"]}** (${l["permalink"]})${l["universal"] ? " *(universal)*" : ""}`).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { languages } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
