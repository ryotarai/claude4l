import { create } from "@bufbuild/protobuf";
import { LinearClient } from "@linear/sdk";
import { LinearWebhookClient } from "@linear/sdk/webhooks";
import { Hono } from "hono";
import { AgentActivitySchema } from "../gen/agent/v1/agent_pb.js";
import { config } from "./config.js";
import { getInfra } from "./infra.js";
import { streamManager } from "./rpc.js";
import { getAccessToken } from "./token.js";

export function registerWebhookRoutes(app: Hono) {
  const webhookClient = new LinearWebhookClient(config.LINEAR_WEBHOOK_SECRET);
  const handler = webhookClient.createHandler();

  handler.on("AgentSessionEvent", async (payload) => {
    console.log("Agent session event:", payload);

    switch (payload.action) {
      case "created": {
        console.log("Agent session created:", payload.agentSession.id);

        // Extract organization ID from payload
        // Validating payload structure might be needed if SDK types don't match runtime
        const organizationId = (payload as any).organizationId || (payload as any).organization?.id;

        if (!organizationId) {
          console.error("Could not determine organization ID from webhook payload", payload);
          // If we can't determine org, we can't find the correct token except via fallback
          // But strict multi-tenant requires orgId.
          // We can try without orgId and hope there's only one installation in DB (dev mode)
        }

        let accessToken: string | undefined;

        // Attempt to acknowledge immediately to prevent timeout
        try {
          // Attempt to get token (including refresh if needed)
          accessToken = await getAccessToken(organizationId);

          if (accessToken) {
            const client = new LinearClient({ accessToken });
            await client.createAgentActivity({
              agentSessionId: payload.agentSession.id,
              content: { type: "thought", body: "Starting agent..." }
            });
            console.log("Sent initial acknowledgment to Linear.");
          }
        } catch (e) {
          console.warn("Failed to send initial acknowledgment:", e);
        }

        if (!accessToken) {
          console.error("No access token available to start agent.");
          return;
        }

        const infra = getInfra();

        // Register issue mapping
        if (payload.agentSession.issue?.id) {
          streamManager.registerIssue(payload.agentSession.issue.id, payload.agentSession.id);
        }

        if (organizationId) {
          streamManager.registerSessionOrganization(payload.agentSession.id, organizationId);
        }

        // The payload type from the handler is specific, verify if it matches what startAgent expects
        // Assuming yes or casting as needed, but payload is fully typed.
        await infra.startAgent(payload.agentSession.id, payload as any, accessToken);
        return;
      }
      case "prompted": {
        // User replied
        const sessionId = payload.agentSession.id;

        const body = payload.agentActivity?.content?.body?.trim().toLowerCase();

        if (!body) {
          console.warn(`[Webhook] Received empty body for session ${sessionId}`);
          return;
        }

        if (body.match(/^(approve|deny)\s+([a-z0-9]+)$/i)) {
          const match = body.match(/^(approve|deny)\s+([a-z0-9]+)$/i);
          const approved = match && match[1].toLowerCase() === "approve";
          const id = match && match[2].toLowerCase();

          if (id) {
            console.log(`[Webhook] Received approval '${approved}' for session ${sessionId} with ID ${id}`);
            const activity = create(AgentActivitySchema, {
              type: "result",
              body: JSON.stringify({ id, approved })
            });
            streamManager.sendActivity(sessionId, activity, "result");
          }
        } else if (body === "yes" || body === "no") {
          // Fallback for legacy (though Agent might not support it well if it expects JSON, but keeps it for now)
          console.log(`[Webhook] Received legacy approval '${body}' for session ${sessionId}`);
          // We can't send an ID, so this might be ignored by the updated Agent, but good to log.
          const activity = create(AgentActivitySchema, { type: "text", body });
          streamManager.sendActivity(sessionId, activity, "result");
        }
        return
      }
    }
  });

  app.post("/webhook", async (c) => {
    // LinearWebhookClient handler expects a Request object (Web Standard)
    // Hono's c.req.raw is a standard Request
    return handler(c.req.raw);
  });
}
