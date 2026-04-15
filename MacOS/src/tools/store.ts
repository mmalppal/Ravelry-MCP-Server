import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";
import { MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE } from "../constants.js";

export function registerStoreTools(server: McpServer, client: AxiosInstance): void {
  // ─── DELIVERIES ────────────────────────────────────────────────────────────
  server.registerTool("ravelry_list_deliveries", {
    title: "List Deliveries",
    description: `List products purchased by or gifted to the current user. Requires deliveries-read OAuth scope.
Args: page, page_size
Returns all fields: id, created_at, delivery_url, products (array with id, name, patterns, pattern_sources)`,
    inputSchema: z.object({
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ deliveries: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/deliveries/list.json", { params });
      const deliveries = data.deliveries ?? [];
      const text = deliveries.length
        ? `## Deliveries (${(data.paginator as any)?.results ?? deliveries.length})\n\n` +
          deliveries.map((d, i) => `${i + 1}. Delivery ID: ${d["id"]} — ${d["created_at"]}`).join("\n")
        : "No deliveries found.";
      return { content: [{ type: "text", text }], structuredContent: { deliveries, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_renew_delivery", {
    title: "Renew Delivery",
    description: `Renew an expired digital product delivery token/URL. Useful for in-store sales programs.
Args: id (delivery ID), customer_email_address
Returns: renewed delivery with fresh delivery_url`,
    inputSchema: z.object({
      id: z.number().int().describe("Delivery ID"),
      customer_email_address: z.string().email().describe("Email address supplied during original checkout"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { id, ...body } = params;
      const { data } = await client.post<{ delivery: Record<string, unknown> }>(
        `/deliveries/${id}/renew.json`, body);
      return { content: [{ type: "text", text: `Delivery renewed (ID: ${id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── CARTS ─────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_create_cart", {
    title: "Create Cart",
    description: `Create a new cart for integrating external pattern stores with the Ravelry library. Requires cart API access from Ravelry.
Args: store_id (integer — provided by Ravelry)
Returns: the newly created cart with all fields`,
    inputSchema: z.object({
      store_id: z.number().int().describe("ID of the store to associate with the cart (provided by Ravelry)"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ cart: Record<string, unknown> }>("/carts/create.json", params);
      const c = data.cart;
      return { content: [{ type: "text", text: `Cart created (ID: ${c["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_add_to_cart", {
    title: "Add Product to Cart",
    description: `Add a product to a cart using its SKU item code.
Args: id (cart ID), item_code (product SKU / alphanumeric item number from your Ravelry store)
Returns: the updated cart with its current contents`,
    inputSchema: z.object({
      id: z.number().int().describe("Cart ID"),
      item_code: z.string().describe("Product SKU / alphanumeric item number"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { id, ...body } = params;
      const { data } = await client.post<{ cart: Record<string, unknown> }>(`/carts/${id}/add.json`, body);
      return { content: [{ type: "text", text: `Product added to cart (cart ID: ${id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_checkout_cart", {
    title: "External Checkout Cart",
    description: `Notify Ravelry that a cart has been checked out externally. Creates an invoice, marks it paid, and delivers products to the customer.
Args: id (cart ID), payment_reference (optional custom text for the invoice, e.g. your internal invoice number)
Returns: the generated invoice`,
    inputSchema: z.object({
      id: z.number().int().describe("Cart ID"),
      payment_reference: z.string().optional().describe("Custom text for the Ravelry invoice (your internal invoice number, not visible to customer)"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { id, ...body } = params;
      const { data } = await client.post<{ invoice: Record<string, unknown> }>(`/carts/${id}/external_checkout.json`, body);
      const inv = data.invoice;
      return { content: [{ type: "text", text: `Cart checked out. Invoice ID: ${inv["id"]}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── IN-STORE SALES ────────────────────────────────────────────────────────
  server.registerTool("ravelry_in_store_create_cart", {
    title: "In-Store: Create Cart",
    description: `Create a new in-store sales cart. Only useful for retail shops participating in the Ravelry In Store Sales program.
Args: customer_name, customer_email_address or customer_user_id (at least one required)
Returns: the newly created combined cart`,
    inputSchema: z.object({
      customer_name: z.string().optional(),
      customer_email_address: z.string().email().optional().describe("Email for notification (required if no customer_user_id)"),
      customer_user_id: z.string().optional().describe("Ravelry user ID (required if no customer_email_address)"),
    }).strict().refine(d => d.customer_email_address !== undefined || d.customer_user_id !== undefined, {
      message: "Provide either customer_email_address or customer_user_id",
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ combined_cart: Record<string, unknown> }>("/in_store_sales/carts/create.json", params);
      const c = data.combined_cart;
      return { content: [{ type: "text", text: `In-store cart created (ID: ${c["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_in_store_show_cart", {
    title: "In-Store: Show Cart",
    description: `View a previously created in-store cart.
Args: id (cart ID)
Returns: the combined cart with all fields`,
    inputSchema: z.object({
      id: z.number().int().describe("Cart ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ combined_cart: Record<string, unknown> }>(`/in_store_sales/carts/${params.id}.json`);
      return { content: [{ type: "text", text: `Cart ID: ${params.id}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_in_store_add", {
    title: "In-Store: Add Product",
    description: `Add a product to an in-store cart by product ID.
Args: id (cart ID), product_id (integer)
Returns: updated combined cart`,
    inputSchema: z.object({
      id: z.number().int().describe("Cart ID"),
      product_id: z.number().int().describe("Product ID to add"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { id, ...body } = params;
      const { data } = await client.post<{ combined_cart: Record<string, unknown> }>(`/in_store_sales/carts/${id}/add.json`, body);
      return { content: [{ type: "text", text: `Product added to in-store cart (ID: ${id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_in_store_add_by_pattern", {
    title: "In-Store: Add Product by Pattern",
    description: `Add a product to an in-store cart using a pattern ID of a related pattern.
Args: id (cart ID), pattern_id (integer)
Returns: updated combined cart`,
    inputSchema: z.object({
      id: z.number().int().describe("Cart ID"),
      pattern_id: z.number().int().describe("Pattern ID — the associated product will be added"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { id, ...body } = params;
      const { data } = await client.post<{ combined_cart: Record<string, unknown> }>(`/in_store_sales/carts/${id}/add_by_pattern.json`, body);
      return { content: [{ type: "text", text: `Product added via pattern to in-store cart (ID: ${id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_in_store_checkout", {
    title: "In-Store: Checkout Cart",
    description: `Checkout an in-store cart. Wholesale price is added to your monthly bill. Completes the sale and delivers products.
Args: id (cart ID), disable_email_notification (default false)
Returns: the completed sales records including digital deliveries`,
    inputSchema: z.object({
      id: z.number().int().describe("Cart ID to checkout"),
      disable_email_notification: z.boolean().optional().describe("Set true to prevent Ravelry from sending a receipt email to the customer"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { id, ...body } = params;
      const { data } = await client.post<{ in_store_sales: Record<string, unknown>[] }>(`/in_store_sales/carts/${id}/checkout.json`, body);
      const sales = data.in_store_sales ?? [];
      return { content: [{ type: "text", text: `Checkout complete. ${sales.length} sale(s) recorded.` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── APP CONFIG / DATA ─────────────────────────────────────────────────────
  server.registerTool("ravelry_get_app_config", {
    title: "Get App Config",
    description: `Get Ravelry-specific application configuration settings (stored per app, not per user).
Args: keys (space-delimited list of keys to retrieve; omit to get all)
Returns: config hash with the requested key/value pairs`,
    inputSchema: z.object({
      keys: z.string().optional().describe("Space-delimited list of config keys to retrieve"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ config: Record<string, unknown> }>("/app/config/get.json", { params });
      return { content: [{ type: "text", text: `App config: ${JSON.stringify(data.config, null, 2)}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_set_app_config", {
    title: "Set App Config",
    description: `Set Ravelry-specific application configuration. Supported keys: profile_badge (0|1) — enables/disables app badge in user's profile (should be opt-in).
Args: profile_badge (0 or 1)
Returns: updated config`,
    inputSchema: z.object({
      profile_badge: z.union([z.literal(0), z.literal(1)]).optional().describe("0 to disable, 1 to enable app badge in user profile"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ config: Record<string, unknown> }>("/app/config/set.json", params);
      return { content: [{ type: "text", text: `App config updated: ${JSON.stringify(data.config, null, 2)}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_app_config", {
    title: "Delete App Config Keys",
    description: `Delete one or more Ravelry application configuration keys.
Args: keys (space-delimited list of keys to delete)
Returns: the previous values of the deleted keys`,
    inputSchema: z.object({
      keys: z.string().describe("Space-delimited list of config keys to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ config: Record<string, unknown> }>("/app/config/delete.json", params);
      return { content: [{ type: "text", text: `App config keys deleted` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_app_data", {
    title: "Get App Data",
    description: `Get user-and-app-specific key/value data stored by this application on Ravelry. Useful for syncing or backing up app settings per user.
Args: keys (space-delimited list of keys to retrieve; omit to get all)
Returns: data hash with key/value pairs`,
    inputSchema: z.object({
      keys: z.string().optional().describe("Space-delimited list of data keys to retrieve"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ data: Record<string, unknown> }>("/app/data/get.json", { params });
      return { content: [{ type: "text", text: `App data: ${JSON.stringify(data.data, null, 2)}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_set_app_data", {
    title: "Set App Data",
    description: `Store user-and-app-specific key/value data on Ravelry. You may send any key/value pairs as query parameters.
Args: provide any key/value pairs to store (as individual fields in the input object)
Returns: the stored data hash`,
    inputSchema: z.object({}).catchall(z.string()).describe("Key/value pairs to store"),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ data: Record<string, unknown> }>("/app/data/set.json", params);
      return { content: [{ type: "text", text: `App data updated` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_app_data", {
    title: "Delete App Data Keys",
    description: `Delete one or more user-and-app-specific data keys stored on Ravelry.
Args: keys (space-delimited list of keys to delete)
Returns: the previous values of the deleted keys`,
    inputSchema: z.object({
      keys: z.string().describe("Space-delimited list of data keys to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ data: Record<string, unknown> }>("/app/data/delete.json", params);
      return { content: [{ type: "text", text: `App data keys deleted` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── EXTRAS ────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_create_attachment", {
    title: "Create Attachment",
    description: `Convert an uploaded image into an attachment that can be referenced in Markdown/HTML fields (forum posts, messages, etc.). Requires a Ravelry Extras subscription.
Args: image_id (integer — from a prior /upload/image.json call)
Returns: image_path (relative URL to insert into Markdown or HTML)
Note: call this with no image_id to test if the user has Extras access (403 = no access).`,
    inputSchema: z.object({
      image_id: z.number().int().describe("Uploaded image ID from /upload/image.json"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ image_path: string }>("/extras/create_attachment.json", params);
      return { content: [{ type: "text", text: `Attachment created. Image path: ${data.image_path}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── DRAFTS ────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_list_drafts", {
    title: "List Draft Patterns",
    description: `List draft patterns associated with the current user's pro account(s). Requires patternstore-read or patternstore-write OAuth scope.
Args: business_id (optional — filter to a specific pro account)
Returns: list of businesses and their draft patterns with all fields`,
    inputSchema: z.object({
      business_id: z.number().int().optional().describe("Filter to drafts for a specific business (pro account) ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ businesses: Record<string, unknown>[]; draft_patterns: Record<string, unknown>[] }>(
        "/drafts/patterns/list.json", { params });
      const drafts = data.draft_patterns ?? [];
      const text = drafts.length
        ? `## Draft Patterns (${drafts.length})\n\n` +
          drafts.map((d, i) => `${i + 1}. **${d["name"] ?? "Untitled"}** (ID: ${d["id"]})`).join("\n")
        : "No draft patterns found.";
      return { content: [{ type: "text", text }], structuredContent: { businesses: data.businesses, draft_patterns: drafts } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_draft", {
    title: "Get Draft Pattern",
    description: `Get full details for a single draft pattern. Requires patternstore-read or patternstore-write OAuth scope.
Args: id (draft pattern ID)
Returns: draft_pattern with all fields`,
    inputSchema: z.object({
      id: z.number().int().describe("Draft pattern ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ draft_pattern: Record<string, unknown> }>(`/drafts/patterns/${params.id}.json`);
      const d = data.draft_pattern;
      return { content: [{ type: "text", text: `## ${d["name"] ?? "Draft"} (ID: ${d["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_draft", {
    title: "Create Draft Pattern",
    description: `Create a new draft pattern. Requires patternstore-read or patternstore-write scope. Must supply a draft_business_id.
Args: draft_business_id (required), name, plus any other DraftPattern fields
Returns: the newly created draft_pattern with all fields`,
    inputSchema: z.object({
      draft_business_id: z.number().int().describe("Pro account (business) ID to associate this draft with"),
      name: z.string().optional().describe("Pattern name"),
      notes: z.string().optional(),
      craft_id: z.number().int().optional(),
      price: z.number().optional(),
      currency: z.string().optional(),
      free: z.boolean().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ draft_pattern: Record<string, unknown> }>("/drafts/patterns/create.json", params);
      const d = data.draft_pattern;
      return { content: [{ type: "text", text: `Draft pattern created: ${d["name"] ?? "Untitled"} (ID: ${d["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_draft", {
    title: "Update Draft Pattern",
    description: `Update an existing draft pattern. Requires patternstore-read or patternstore-write scope.
Args: draft_pattern_id (required), plus any DraftPattern fields to update
Returns: updated draft_pattern with all fields`,
    inputSchema: z.object({
      draft_pattern_id: z.number().int().describe("Draft pattern ID"),
      name: z.string().optional(),
      notes: z.string().optional(),
      craft_id: z.number().int().optional(),
      price: z.number().optional(),
      currency: z.string().optional(),
      free: z.boolean().optional(),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { draft_pattern_id, ...body } = params;
      const { data } = await client.put<{ draft_pattern: Record<string, unknown> }>(`/drafts/patterns/${draft_pattern_id}.json`, body);
      const d = data.draft_pattern;
      return { content: [{ type: "text", text: `Draft pattern updated: ${d["name"] ?? "Untitled"} (ID: ${d["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_publish_draft", {
    title: "Publish Draft Pattern",
    description: `Publish a draft pattern to Ravelry's pattern database, or preview it for validation errors/warnings.
Args: draft_pattern_id (required), preview (set true to validate without publishing)
Returns: draft_pattern, pattern (if published), published (boolean), errors, warnings, preview_url`,
    inputSchema: z.object({
      draft_pattern_id: z.number().int().describe("Draft pattern ID to publish"),
      preview: z.boolean().optional().describe("Set true to validate without publishing"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { draft_pattern_id, ...body } = params;
      const { data } = await client.post<{ published: boolean; errors: unknown[]; warnings: unknown[]; preview_url?: string; pattern?: Record<string, unknown> }>(
        `/drafts/patterns/${draft_pattern_id}/publish.json`, body);
      const status = params.preview
        ? `Preview: ${data.errors?.length ? `${data.errors.length} error(s)` : "no errors"}, ${data.warnings?.length ? `${data.warnings.length} warning(s)` : "no warnings"}${data.preview_url ? `\nPreview: ${data.preview_url}` : ""}`
        : data.published ? `Pattern published (ID: ${data.pattern?.["id"]})` : `Publish failed — ${data.errors?.length ?? 0} error(s)`;
      return { content: [{ type: "text", text: status }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_unpublish_draft", {
    title: "Unpublish Draft Pattern",
    description: `Undo a publish operation. Only works if: pattern was published <7 days ago, has not been sold/downloaded, and has not been linked to any projects.
Args: draft_pattern_id
Returns: draft_pattern with all fields`,
    inputSchema: z.object({
      draft_pattern_id: z.number().int().describe("Draft pattern ID to unpublish"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ draft_pattern: Record<string, unknown> }>(
        `/drafts/patterns/${params.draft_pattern_id}/unpublish.json`, {});
      const d = data.draft_pattern;
      return { content: [{ type: "text", text: `Pattern unpublished (ID: ${d["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_reorder_draft_photos", {
    title: "Reorder Draft Pattern Photos",
    description: `Change the display order of photos on a draft pattern. The first photo becomes the primary photo.
Args: draft_pattern_id, sort_order (space-delimited list of photo IDs in desired order)
Returns: photos array with updated ordering`,
    inputSchema: z.object({
      draft_pattern_id: z.number().int().describe("Draft pattern ID"),
      sort_order: z.string().describe("Space-delimited list of photo IDs in the desired display order"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { draft_pattern_id, sort_order } = params;
      const { data } = await client.post<{ photos: Record<string, unknown>[] }>(
        `/drafts/patterns/${draft_pattern_id}/reorder_photos.json`, { sort_order });
      return { content: [{ type: "text", text: `Photos reordered (${data.photos?.length ?? 0} photos)` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
