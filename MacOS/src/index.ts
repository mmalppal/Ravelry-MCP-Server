import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";

import { createRavelryClient } from "./services/ravelry-client.js";
import { registerUserTools } from "./tools/user.js";
import { registerPatternTools } from "./tools/patterns.js";
import { registerNotebookTools } from "./tools/notebook.js";
import { registerYarnTools } from "./tools/yarns.js";
import { registerReferenceTools } from "./tools/reference.js";
import { registerSocialTools } from "./tools/social.js";
import { registerStoreTools } from "./tools/store.js";

function getEnvOrThrow(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required environment variable: ${key}`);
  return val;
}

function createServer(): McpServer {
  const client = createRavelryClient(
    getEnvOrThrow("RAVELRY_ACCESS_KEY"),
    getEnvOrThrow("RAVELRY_PERSONAL_KEY")
  );
  const server = new McpServer({ name: "ravelry-mcp-server", version: "1.0.0" });
  registerUserTools(server, client);
  registerPatternTools(server, client);
  registerNotebookTools(server, client);
  registerYarnTools(server, client);
  registerReferenceTools(server, client);
  registerSocialTools(server, client);
  registerStoreTools(server, client);
  return server;
}

async function runStdio(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Ravelry MCP server running via stdio");
}

async function runHTTP(): Promise<void> {
  const app = express();
  app.use(express.json());
  app.post("/mcp", async (req, res) => {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true,
    });
    res.on("close", () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.get("/health", (_req, res) => res.json({ status: "ok", server: "ravelry-mcp-server" }));
  const port = parseInt(process.env.PORT ?? "3000");
  app.listen(port, () => console.error(`Ravelry MCP server running on http://localhost:${port}/mcp`));
}

const transport = process.env.TRANSPORT ?? "stdio";
if (transport === "http") {
  runHTTP().catch((err) => { console.error(err); process.exit(1); });
} else {
  runStdio().catch((err) => { console.error(err); process.exit(1); });
}
