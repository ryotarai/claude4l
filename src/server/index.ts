import { Hono } from "hono";
import { registerAgentRoutes } from "./agent_api.js";
import { config } from "./config.js";
import { registerOAuthRoutes } from "./oauth.js";
import { registerWebhookRoutes } from "./webhook.js";

const app = new Hono();

// Register routes
registerWebhookRoutes(app);
registerOAuthRoutes(app);
registerAgentRoutes(app);

import { connectNodeAdapter } from "@connectrpc/connect-node";
import { getRequestListener } from "@hono/node-server";
import { createServer } from "node:http";
import agentRpc from "./rpc.js";

const start = async () => {
  try {
    const port = parseInt(config.PORT);
    console.log(`Server is running on port ${port}`);

    // Create ConnectRPC handler
    const connectHandler = connectNodeAdapter({
      routes: agentRpc,
    });

    // Create Hono handler
    const honoHandler = getRequestListener(app.fetch);

    // Create HTTP server that dispatches to either ConnectRPC or Hono
    const server = createServer((req, res) => {
      // Simple routing based on URL prefix for ConnectRPC
      if (req.url?.startsWith("/agent.v1.AgentService")) {
        connectHandler(req, res);
      } else {
        honoHandler(req, res);
      }
    });

    server.listen(port);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
};

start();
