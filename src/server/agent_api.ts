import { LinearClient } from "@linear/sdk";
import fs from "fs/promises";
import { Hono } from "hono";
import path from "path";
import { AgentActivityRequest } from "../shared/service.js";

// This file implements the "server-side" of the Agent-Server communication.
// The Agent will call these endpoints to report progress.

export function registerAgentRoutes(app: Hono) {
  // Simple JSON API for now instead of full RPC
  
  app.post("/api/agent/activity", async (c) => {
    const body = await c.req.json() as AgentActivityRequest;
    console.log(`[Agent ${body.sessionId}] ACTIVITY: ${JSON.stringify(body.activity)}`);
    
    try {
      const credsPath = path.join(process.cwd(), "tmp/creds.json");
      const credsContent = await fs.readFile(credsPath, "utf-8");
      const creds = JSON.parse(credsContent);
      
      if (!creds.access_token) {
        throw new Error("No access token found in tmp/creds.json");
      }

      const client = new LinearClient({ accessToken: creds.access_token });
      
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
