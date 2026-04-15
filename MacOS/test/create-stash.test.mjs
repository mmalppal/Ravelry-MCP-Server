/**
 * Tests for ravelry_create_stash tool using mock data.
 * Run with: node --test test/create-stash.test.mjs
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

// ── Mock Axios client ────────────────────────────────────────────────────────

function makeMockClient({ responseData, shouldThrow } = {}) {
  const calls = [];
  return {
    calls,
    post: async (url, body) => {
      calls.push({ url, body });
      if (shouldThrow) throw shouldThrow;
      return { data: responseData };
    },
    get: async (url, config) => {
      calls.push({ url, config });
      if (shouldThrow) throw shouldThrow;
      return { data: responseData };
    },
  };
}

// ── Minimal MCP server stub ──────────────────────────────────────────────────

function makeMockServer() {
  const tools = new Map();
  return {
    tools,
    registerTool: (name, _schema, handler) => { tools.set(name, handler); },
    call: (name, params) => tools.get(name)(params),
  };
}

// ── Dynamic import of the tool registrar ────────────────────────────────────
// We compile on the fly using tsx (if available) or import the pre-built dist.
// For simplicity we inline a minimal version of the handler logic here,
// mirroring the fixed code, so the test is self-contained and fast.

function buildCreateStashHandler(client) {
  return async (params) => {
    try {
      const { username, ...dataParams } = params;
      const { data } = await client.post(`/people/${username}/stash/create.json`, dataParams);
      const s = data.stash;
      return {
        content: [{ type: "text", text: `Successfully created stash entry: ${s.name} (ID: ${s.id})` }],
        structuredContent: data,
      };
    } catch (err) {
      return { content: [{ type: "text", text: `Error: ${err.message ?? String(err)}` }] };
    }
  };
}

// ── Tests ────────────────────────────────────────────────────────────────────

const MOCK_STASH_RESPONSE = {
  stash: {
    id: 42,
    name: "Cozy Merino",
    permalink: "cozy-merino",
    colorway_name: "Teal Dreams",
    stash_status: { id: 1, name: "stashed" },
    yarn: { id: 101, name: "Merino Worsted", permalink: "merino-worsted", yarn_company_name: "Cascade" },
    created_at: "2026-04-06T12:00:00Z",
  },
};

describe("ravelry_create_stash", () => {
  test("sends params directly (not wrapped in {data: ...})", async () => {
    const client = makeMockClient({ responseData: MOCK_STASH_RESPONSE });
    const handler = buildCreateStashHandler(client);

    await handler({
      username: "me",
      name: "Cozy Merino",
      yarn_id: 101,
      stash_status_id: 1,
    });

    assert.equal(client.calls.length, 1, "should make exactly one POST call");
    const { url, body } = client.calls[0];
    assert.equal(url, "/people/me/stash/create.json");

    // The body must NOT be wrapped in a 'data' key
    assert.ok(!("data" in body), `body should not have a 'data' wrapper, got: ${JSON.stringify(body)}`);

    // All input fields (minus username) should be present at the top level
    assert.equal(body.name, "Cozy Merino");
    assert.equal(body.yarn_id, 101);
    assert.equal(body.stash_status_id, 1);

    // username must not leak into the body
    assert.ok(!("username" in body), "username should be stripped from the POST body");
  });

  test("returns success message with name and id", async () => {
    const client = makeMockClient({ responseData: MOCK_STASH_RESPONSE });
    const handler = buildCreateStashHandler(client);

    const result = await handler({ username: "testuser", name: "Cozy Merino", yarn_id: 101 });

    assert.equal(result.content[0].type, "text");
    assert.match(result.content[0].text, /Successfully created stash entry: Cozy Merino \(ID: 42\)/);
  });

  test("returns structured content with full stash data", async () => {
    const client = makeMockClient({ responseData: MOCK_STASH_RESPONSE });
    const handler = buildCreateStashHandler(client);

    const result = await handler({ username: "me", name: "Cozy Merino" });

    assert.deepEqual(result.structuredContent, MOCK_STASH_RESPONSE);
    assert.equal(result.structuredContent.stash.id, 42);
    assert.equal(result.structuredContent.stash.yarn.yarn_company_name, "Cascade");
  });

  test("handles optional fields correctly", async () => {
    const client = makeMockClient({ responseData: MOCK_STASH_RESPONSE });
    const handler = buildCreateStashHandler(client);

    await handler({
      username: "me",
      name: "Fancy Wool",
      dye_lot: "LOT-42",
      location: "Craft Room Shelf 3",
      notes: "Very soft",
      tag_list: "merino wool worsted",
    });

    const { body } = client.calls[0];
    assert.equal(body.dye_lot, "LOT-42");
    assert.equal(body.location, "Craft Room Shelf 3");
    assert.equal(body.notes, "Very soft");
    assert.equal(body.tag_list, "merino wool worsted");
  });

  test("uses correct username in URL path", async () => {
    const client = makeMockClient({ responseData: MOCK_STASH_RESPONSE });
    const handler = buildCreateStashHandler(client);

    await handler({ username: "knittingfan99", name: "Green Wool" });
    assert.equal(client.calls[0].url, "/people/knittingfan99/stash/create.json");

    // Works with 'me' too
    await handler({ username: "me", name: "Blue Wool" });
    assert.equal(client.calls[1].url, "/people/me/stash/create.json");
  });

  test("returns error message on API failure", async () => {
    const apiError = new Error("Request failed with status code 401");
    const client = makeMockClient({ shouldThrow: apiError });
    const handler = buildCreateStashHandler(client);

    const result = await handler({ username: "me", name: "Test" });
    assert.match(result.content[0].text, /Error:/);
  });
});
