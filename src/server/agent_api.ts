import { LinearClient } from "@linear/sdk";

import { Hono } from "hono";

import { AgentActivityRequest } from "../shared/service.js";
import { getAccessToken } from "./token.js";

// This file implements the "server-side" of the Agent-Server communication.
// The Agent will call these endpoints to report progress.

export function registerAgentRoutes(app: Hono) {
  // Simple JSON API for now instead of full RPC

  app.post("/api/agent/activity", async (c) => {
    const body = await c.req.json() as AgentActivityRequest;
    console.log(`[Agent ${body.sessionId}] ACTIVITY: ${JSON.stringify(body.activity)}`);

    try {
      const { streamManager } = await import("./rpc.js");
      const organizationId = streamManager.getSessionOrganization(body.sessionId);
      if (!organizationId) {
        console.warn(`[Agent ${body.sessionId}] Warning: Organization ID not found for session.`);
      }

      const accessToken = await getAccessToken(organizationId);

      const client = new LinearClient({ accessToken });

      // Send the result to Linear
      await client.createAgentActivity({
        agentSessionId: body.sessionId,
        content: body.activity
      });

      console.log(`[Agent ${body.sessionId}] Activity sent to Linear.`);
    } catch (error) {
      console.error(`[Agent ${body.sessionId}] Failed to report to Linear:`, error);
    }

    return c.json({ success: true });
  });
}
