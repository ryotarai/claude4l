import { LinearClient } from "@linear/sdk";
import { LinearWebhookClient } from "@linear/sdk/webhooks";
import fs from "fs/promises";
import { Hono } from "hono";
import path from "path";
import { config } from "./config.js";
import { getInfra } from "./infra.js";

export function registerWebhookRoutes(app: Hono) {
  const webhookClient = new LinearWebhookClient(config.LINEAR_WEBHOOK_SECRET);
  const handler = webhookClient.createHandler();

  handler.on("AgentSessionEvent", async (payload) => {
    console.log("Agent session created:", payload.agentSession.id);
    
    // Attempt to acknowledge immediately to prevent timeout
    try {
      const credsPath = path.join(process.cwd(), "tmp/creds.json");
      const credsContent = await fs.readFile(credsPath, "utf-8");
      const creds = JSON.parse(credsContent);
      
      if (creds.access_token) {
        const client = new LinearClient({ accessToken: creds.access_token });
        await client.createAgentActivity({
          agentSessionId: payload.agentSession.id,
          content: { type: "thought", body: "Starting agent..." }
        });
        console.log("Sent initial acknowledgment to Linear.");
      }
    } catch (e) {
      console.warn("Failed to send initial acknowledgment:", e);
    }

    const infra = getInfra();
    // The payload type from the handler is specific, verify if it matches what startAgent expects
    // Assuming yes or casting as needed, but payload is fully typed.
    await infra.startAgent(payload.agentSession.id, payload as any);
  });

  app.post("/webhook", async (c) => {
    // LinearWebhookClient handler expects a Request object (Web Standard)
    // Hono's c.req.raw is a standard Request
    return handler(c.req.raw);
  });
}
