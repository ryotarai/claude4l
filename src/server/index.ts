import { serve } from "@hono/node-server";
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

const start = async () => {
  try {
    const port = parseInt(config.PORT);
    console.log(`Server is running on port ${port}`);
    serve({
      fetch: app.fetch,
      port
    });
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
};

start();
