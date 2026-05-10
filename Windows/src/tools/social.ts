import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AxiosInstance } from "axios";
import { z } from "zod";
import { formatApiError } from "../services/ravelry-client.js";
import { MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE } from "../constants.js";

export function registerSocialTools(server: McpServer, client: AxiosInstance): void {
  // ─── COMMENTS ──────────────────────────────────────────────────────────────
  server.registerTool("ravelry_list_comments", {
    title: "List User Comments",
    description: `Get the list of comments left by a user.
Args: username ("me" or Ravelry username), page, page_size
Returns all fields: id, body, body_html, created_at, type, commented (the item commented on)
Note: only the authenticated user's own comment history can be retrieved.`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ comments: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        `/people/${params.username}/comments/list.json`,
        { params: { page: params.page, page_size: params.page_size } });
      const comments = data.comments ?? [];
      const text = comments.length
        ? `## ${params.username}'s Comments (${comments.length})\n\n` +
          comments.map((c, i) => `${i + 1}. [${c["created_at"]}] ${String(c["body"] ?? "").slice(0, 100)}${String(c["body"] ?? "").length > 100 ? "…" : ""}`).join("\n")
        : "No comments found.";
      return { content: [{ type: "text", text }], structuredContent: { comments, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_comment", {
    title: "Create Comment",
    description: `Post a comment on a project, pattern, yarn, or stash entry. Requires message-write permission.
Args:
  - type: "project" | "pattern" | "yarn" | "stash"
  - commented_id: ID of the item being commented on
  - body: comment text (Markdown/HTML accepted)
  - reply_to_id: ID of comment being replied to (optional; only owner can reply)
Returns: newly created comment with all fields: id, body, body_html, created_at, user`,
    inputSchema: z.object({
      type: z.enum(["project", "pattern", "yarn", "stash"]).describe("Type of item being commented on"),
      commented_id: z.number().int().describe("ID of the item being commented on"),
      body: z.string().describe("Comment body — Markdown or HTML accepted"),
      reply_to_id: z.number().int().optional().describe("ID of comment being replied to"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ comment: Record<string, unknown> }>("/comments/create.json", params);
      const c = data.comment;
      return { content: [{ type: "text", text: `Comment posted (ID: ${c["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_comment", {
    title: "Delete Comment",
    description: `Delete a comment. Requires message-write permission. A user may delete their own comments or comments on items they own.
Args: id (comment ID)
Returns: deleted comment`,
    inputSchema: z.object({
      id: z.number().int().describe("Comment ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ comment: Record<string, unknown> }>(`/comments/${params.id}.json`);
      return { content: [{ type: "text", text: `Comment deleted (ID: ${params.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── MESSAGES ──────────────────────────────────────────────────────────────
  server.registerTool("ravelry_list_messages", {
    title: "List Messages",
    description: `Get private messages from a folder. Requires message-write permission.
Args:
  - folder: "inbox" | "sent" | "archived"
  - page, page_size
  - search: full text search within messages
  - unread_only: set true to return only unread messages
  - sort: "time" (oldest first) | "time_" (newest first, default)
Returns all fields: id, subject, body, created_at, read, sender, recipient`,
    inputSchema: z.object({
      folder: z.enum(["inbox", "sent", "archived"]).describe("Folder to list"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      search: z.string().optional(),
      unread_only: z.boolean().optional(),
      sort: z.enum(["time", "time_"]).optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ messages: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/messages/list.json", { params });
      const messages = data.messages ?? [];
      const text = messages.length
        ? `## Messages — ${params.folder} (${(data.paginator as any)?.results ?? messages.length})\n\n` +
          messages.map((m, i) =>
            `${i + 1}. **${m["subject"] ?? "(no subject)"}**${m["read"] ? "" : " 🔵"} — from ${(m["sender"] as any)?.username ?? "?"} [${m["created_at"]}]`
          ).join("\n")
        : "No messages found.";
      return { content: [{ type: "text", text }], structuredContent: { messages, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_create_message", {
    title: "Send Message",
    description: `Send a private message to another Ravelry user. Requires message-write permission. Messages cannot be edited after sending.
Args: recipient (username), subject, body (Markdown/HTML accepted)
Returns: the sent message with all fields`,
    inputSchema: z.object({
      recipient: z.string().describe("Username of the recipient"),
      subject: z.string().describe("Message subject"),
      body: z.string().describe("Message body — Markdown or HTML accepted"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.post<{ message: Record<string, unknown> }>("/messages/create.json", params);
      const m = data.message;
      return { content: [{ type: "text", text: `Message sent to ${params.recipient} (ID: ${m["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_delete_message", {
    title: "Delete Message",
    description: `Permanently delete a private message. Requires message-write permission.
Args: id (message ID)
Returns: deleted message`,
    inputSchema: z.object({
      id: z.number().int().describe("Message ID to delete"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.delete<{ message: Record<string, unknown> }>(`/messages/${params.id}.json`);
      return { content: [{ type: "text", text: `Message deleted (ID: ${params.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_archive_message", {
    title: "Archive Message",
    description: `Move a message from inbox to the archived folder. Requires message-write permission.
Args: id (message ID)
Returns: the archived message`,
    inputSchema: z.object({
      id: z.number().int().describe("Message ID to archive"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ message: Record<string, unknown> }>(`/messages/${params.id}/archive.json`, {});
      return { content: [{ type: "text", text: `Message archived (ID: ${params.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── FRIENDS ───────────────────────────────────────────────────────────────
  server.registerTool("ravelry_list_friends", {
    title: "List Friends",
    description: `Get a user's full friend list with friendship records.
Args: username ("me" or Ravelry username)
Returns all fields: id, friend_user (username, profile_url), created_at, collections`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ friendships: Record<string, unknown>[]; collections: Record<string, unknown>[] }>(
        `/people/${params.username}/friends/list.json`);
      const friendships = data.friendships ?? [];
      const text = friendships.length
        ? `## ${params.username}'s Friends (${friendships.length})\n\n` +
          friendships.map((f, i) => `${i + 1}. **${(f["friend_user"] as any)?.username ?? "?"}**`).join("\n")
        : `${params.username} has no friends listed.`;
      return { content: [{ type: "text", text }], structuredContent: { friendships, collections: data.collections } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_friends_activity", {
    title: "Get Friends Activity",
    description: `Get a feed of recent activity from a user's friends (last 30 days).
Args:
  - username: "me" or Ravelry username
  - page, page_size (max 50)
  - activity_type_keys: space-delimited filter — accepted values: added-project-photo added-stash-photo queued-pattern added-favorite added-handspun-photo
Returns all fields: id, activity_type, created_at, user, object (the item that was acted on)`,
    inputSchema: z.object({
      username: z.string().describe("Ravelry username, or 'me'"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(50).default(25),
      activity_type_keys: z.string().optional().describe("Space-delimited: added-project-photo added-stash-photo queued-pattern added-favorite added-handspun-photo"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ activities: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        `/people/${params.username}/friends/activity.json`, { params: {
          page: params.page, page_size: params.page_size, activity_type_keys: params.activity_type_keys,
        }});
      const activities = data.activities ?? [];
      const text = activities.length
        ? `## Friends Activity\n\n` +
          activities.map((a, i) =>
            `${i + 1}. **${(a["user"] as any)?.username ?? "?"}** — ${a["activity_type"]} [${a["created_at"]}]`
          ).join("\n")
        : "No recent friends activity.";
      return { content: [{ type: "text", text }], structuredContent: { activities, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_add_friend", {
    title: "Add Friend",
    description: `Add a Ravelry user as a friend.
Args: username ("me" or the authenticated user's username), friend_user_id (user ID of the person to add)
Returns: the newly created friendship record`,
    inputSchema: z.object({
      username: z.string().describe("Your Ravelry username, or 'me'"),
      friend_user_id: z.number().int().describe("User ID of the person to add as a friend"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { username, ...body } = params;
      const { data } = await client.post<{ friendship: Record<string, unknown> }>(
        `/people/${username}/friends/create.json`, body);
      const f = data.friendship;
      return { content: [{ type: "text", text: `Friend added (friendship ID: ${f["id"]})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_remove_friend", {
    title: "Remove Friend",
    description: `Delete a friendship record.
Args: username ("me" or your Ravelry username), id (friendship record ID — not the friend's user ID)
Returns: the deleted friendship record`,
    inputSchema: z.object({
      username: z.string().describe("Your Ravelry username, or 'me'"),
      id: z.number().int().describe("Friendship record ID (not the friend's user ID)"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.post<{ friendship: Record<string, unknown> }>(
        `/people/${params.username}/friends/${params.id}/destroy.json`, {});
      return { content: [{ type: "text", text: `Friend removed (friendship ID: ${params.id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── GROUPS ────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_search_groups", {
    title: "Search Groups",
    description: `Search the Ravelry group directory.
Args: query, page, page_size, sort ("best" | "added" | "favorites")
Returns all fields: id, name, permalink, members_count, favorites_count, created_at, first_photo, description_html`,
    inputSchema: z.object({
      query: z.string().optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
      sort: z.enum(["best", "added", "favorites"]).optional(),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (params) => {
    try {
      const { data } = await client.get<{ groups: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/groups/search.json", { params });
      const groups = data.groups ?? [];
      const text = groups.length
        ? `## Group Search (${(data.paginator as any)?.results ?? groups.length} results)\n\n` +
          groups.map((g, i) =>
            `${i + 1}. **${g["name"]}** (${g["members_count"] ?? 0} members)`
          ).join("\n")
        : "No groups found.";
      return { content: [{ type: "text", text }], structuredContent: { groups, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── FORUMS ────────────────────────────────────────────────────────────────
  server.registerTool("ravelry_get_forum_sets", {
    title: "Get Forum Sets",
    description: `Get the forum sets (organized forum collections) for the current user, or the default set.
Returns all fields: id, name, forums (array with id, name, permalink, description, topics_count, posts_count)`,
    inputSchema: z.object({}).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      const { data } = await client.get<{ forum_sets: Record<string, unknown>[] }>("/forums/sets.json");
      const sets = data.forum_sets ?? [];
      const text = sets.length
        ? `## Forum Sets\n\n` +
          sets.map(s => `### ${s["name"]}\n` +
            ((s["selected_forums"] as any[]) ?? (s["forums"] as any[]) ?? []).map((sf: any) => {
              const f = sf.forum ?? sf;
              return `- **${f.name}** (ID: ${f.id}, ${f.topics_count ?? 0} topics)`;
            }).join("\n")
          ).join("\n\n")
        : "No forum sets found.";
      return { content: [{ type: "text", text }], structuredContent: { forum_sets: sets } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_forum_topics", {
    title: "Get Forum Topics",
    description: `Get the topic list for a specific forum.
Args: forum_id (integer), page
Returns all fields: id, title, posts_count, last_post_at, user (starter), sticky, locked, unread_count`,
    inputSchema: z.object({
      forum_id: z.number().int().describe("Forum ID"),
      page: z.number().int().min(1).default(1),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ forum: Record<string, unknown>; topics: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        `/forums/${params.forum_id}/topics.json`, { params: { page: params.page } });
      const topics = data.topics ?? [];
      const text = topics.length
        ? `## Topics in Forum ${params.forum_id}\n\n` +
          topics.map((t, i) =>
            `${i + 1}. **${t["title"]}** — ${t["forum_posts_count"] ?? t["posts_count"] ?? "?"} posts${t["sticky"] ? " 📌" : ""}${t["locked"] ? " 🔒" : ""}`
          ).join("\n")
        : "No topics found.";
      return { content: [{ type: "text", text }], structuredContent: { forum: data.forum, topics, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_filtered_topics", {
    title: "Get Filtered Forum Topics",
    description: `Filter topics across all forums to find those relevant to the authenticated user.
Args:
  - status: "mine" | "reading" | "posting" | "watching" | "ignoring"
  - sort: "started" | "replied" | "posts" | "topic" (default "replied")
  - page, page_size
Returns all fields: id, title, posts_count, last_post_at, forum (name, permalink), user (starter), unread_count`,
    inputSchema: z.object({
      status: z.enum(["mine", "reading", "posting", "watching", "ignoring"]).describe("Filter by user relationship to topic"),
      sort: z.enum(["started", "replied", "posts", "topic"]).default("replied"),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(100).default(25),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ topics: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/forums/filtered_topics.json", { params });
      const topics = data.topics ?? [];
      const text = topics.length
        ? `## Forum Topics (${params.status}) — ${(data.paginator as any)?.results ?? topics.length} results\n\n` +
          topics.map((t, i) =>
            `${i + 1}. **${t["title"]}** in ${(t["forum"] as any)?.name ?? "?"} — ${t["posts_count"]} posts`
          ).join("\n")
        : "No topics found.";
      return { content: [{ type: "text", text }], structuredContent: { topics, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  // ─── FORUM POSTS ───────────────────────────────────────────────────────────
  server.registerTool("ravelry_get_forum_post", {
    title: "Get Forum Post",
    description: `Get a single forum post by ID.
Args: forum_post_id (integer)
Returns all fields: id, body, body_html, created_at, user, topic, vote_totals`,
    inputSchema: z.object({
      forum_post_id: z.number().int().describe("Forum post ID"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ forum_post: Record<string, unknown> }>(
        `/forum_posts/${params.forum_post_id}.json`);
      const p = data.forum_post;
      const lines = [
        `## Forum Post (ID: ${p["id"]})`,
        `**By:** ${(p["user"] as any)?.username ?? "?"}`,
        `**Posted:** ${p["created_at"]}`,
        ``,
        String(p["body"] ?? ""),
      ].filter(s => s !== undefined);
      return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_get_unread_posts", {
    title: "Get Unread Forum Posts",
    description: `Get unread forum posts across all forums for the current user.
Args: page, page_size, include (space-delimited extras: "vote_totals" "user_votes")
Returns all fields: id, body_html, created_at, user, topic (title, forum), vote_totals (if requested)`,
    inputSchema: z.object({
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(100).default(25),
      include: z.string().optional().describe("Space-delimited extras: vote_totals user_votes"),
    }).strict(),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (params) => {
    try {
      const { data } = await client.get<{ posts: Record<string, unknown>[]; paginator: Record<string, unknown> }>(
        "/forum_posts/unread.json", { params });
      const posts = data.posts ?? [];
      const text = posts.length
        ? `## Unread Forum Posts (${(data.paginator as any)?.results ?? posts.length})\n\n` +
          posts.map((p, i) =>
            `${i + 1}. **${(p["topic"] as any)?.title ?? "?"}** by ${(p["user"] as any)?.username ?? "?"} [${p["created_at"]}]`
          ).join("\n")
        : "No unread posts.";
      return { content: [{ type: "text", text }], structuredContent: { posts, paginator: data.paginator } };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_update_forum_post", {
    title: "Update Forum Post",
    description: `Edit the body of one of your own forum posts.
Args: forum_post_id (integer), body (new post content)
Returns: updated forum post with all fields`,
    inputSchema: z.object({
      forum_post_id: z.number().int().describe("Forum post ID to update"),
      body: z.string().describe("New post body"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { forum_post_id, body } = params;
      const { data } = await client.post<{ forum_post: Record<string, unknown> }>(
        `/forum_posts/${forum_post_id}.json`, { body });
      return { content: [{ type: "text", text: `Forum post updated (ID: ${forum_post_id})` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });

  server.registerTool("ravelry_vote_forum_post", {
    title: "Vote on Forum Post",
    description: `Cast or clear a vote on a forum post. Note: voting is rate-limited; avoid bulk voting.
Args:
  - forum_post_id: forum post ID
  - type: "interesting" | "educational" | "funny" | "agree" | "disagree" | "love"
  - vote: true to set your vote, false to clear it
Returns: vote_totals (grouped by type), user_votes (list of types you've voted on)`,
    inputSchema: z.object({
      forum_post_id: z.number().int().describe("Forum post ID"),
      type: z.enum(["interesting", "educational", "funny", "agree", "disagree", "love"]),
      vote: z.boolean().describe("true to cast vote, false to clear it"),
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (params) => {
    try {
      const { forum_post_id, ...body } = params;
      const { data } = await client.post<{ vote_totals: Record<string, unknown>; user_votes: string[] }>(
        `/forum_posts/${forum_post_id}/vote.json`, body);
      const action = params.vote ? "cast" : "cleared";
      return { content: [{ type: "text", text: `Vote ${action} on post ${forum_post_id}` }], structuredContent: data };
    } catch (err) { return { content: [{ type: "text", text: `Error: ${formatApiError(err)}` }] }; }
  });
}
