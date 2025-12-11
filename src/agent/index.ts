import { PermissionResult, query } from "@anthropic-ai/claude-agent-sdk";
import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-node";
import { parseArgs } from "node:util";
import { AgentService } from "../gen/agent/v1/agent_pb.js";
import { AgentActivityRequest } from "../shared/service.js";

// Agent entry point
// This runs in the infra (e.g. separate process, container)

async function main() {
  const { values } = parseArgs({
    options: {
      sessionId: {
        type: "string",
      },
      serverUrl: {
        type: "string",
      },
      payload: {
        type: "string",
      },
    },
  });

  const sessionId = values.sessionId;
  const serverUrl = values.serverUrl;
  const payloadStr = values.payload;

  if (!sessionId || !serverUrl || !payloadStr) {
    console.error("Missing required arguments");
    process.exit(1);
  }

  const payload = JSON.parse(payloadStr);

  console.log(`[Agent] Started for session ${sessionId}`);
  console.log(`[Agent] Payload:`, payload);

  // Helper to call server
  const sendActivity = async (type: "thought" | "elicitation" | "action" | "response" | "error", body: string) => {
    await fetch(`${serverUrl}/api/agent/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        activity: { type, body }
      } as AgentActivityRequest),
    });
  };

  // Extract info from payload
  const agentSession = payload.agentSession;
  const issue = agentSession.issue;
  const comments = agentSession.previousComments || [];
  const latestComment = agentSession.comment;

  if (!issue) {
    throw new Error("No issue found in payload");
  }

  // Construct prompt
  let prompt = `You are an agent helping with Linear issue: ${issue.identifier} - ${issue.title}\n\n`;
  prompt += `Description:\n${issue.description || "(No description)"}\n\n`;

  if (comments.length > 0) {
    prompt += `Previous comments:\n`;
    for (const c of comments) {
      prompt += `- ${c.body} (by ${c.userId})\n`;
    }
    prompt += "\n";
  }

  if (latestComment) {
    prompt += `Latest request:\n${latestComment.body}\n`;
  }

  try {
    await sendActivity("thought", "Agent started processing with Claude Code...");

    // Setup ConnectRPC client and stream listener
    const transport = createConnectTransport({
      baseUrl: serverUrl,
      httpVersion: "1.1"
    });
    const client = createClient(AgentService, transport);

    const pendingApprovals = new Map<string, { resolve: (result: PermissionResult) => void, toolInput: any }>();
    let streamLoopPromise: Promise<void> | null = null;

    // Start stream listener
    streamLoopPromise = (async () => {
      while (true) {
        try {
          console.log("[Agent] Connecting to stream...");
          const stream = client.connect({ sessionId });
          for await (const res of stream) {
            if (res.type.case === "result") {
              const body = res.type.value.body;
              console.log(`[Agent] Received result from stream: ${body}`);

              try {
                const result = JSON.parse(body); // Expected: { id: string, approved: boolean }
                if (result.id && typeof result.approved === 'boolean') {
                  const pending = pendingApprovals.get(result.id);
                  if (pending) {
                    if (result.approved) {
                      pending.resolve({
                        behavior: "allow",
                        updatedInput: pending.toolInput,
                      });
                    } else {
                      pending.resolve({
                        behavior: "deny",
                        message: "Denied by the user",
                      });
                    }
                    pendingApprovals.delete(result.id);
                  } else {
                    console.warn(`[Agent] Received result for unknown ID: ${result.id}`);
                  }
                  continue;
                }
              } catch (e) {
                // Fallback or ignore non-JSON messages if any (e.g. legacy yes/no if we kept it, but we are moving to IDs)
                console.log(`[Agent] Failed to parse result as JSON: ${e}`);
              }

              // Legacy support (optional, can be removed if strictly enforcing new format)
              if (body.toLowerCase() === "yes" || body.toLowerCase() === "no") {
                // We don't have an ID for legacy 'yes/no', so we can't reliably resolve a specific promise if multiple are pending.
                // For now, we ignore or log.
                console.warn("[Agent] Received legacy 'yes/no' response but multiple approvals are now supported via IDs.");
              }
            }
          }
        } catch (err: any) {
          console.error("[Agent] Stream error (will retry in 3s):", err);
          // Wait before reconnecting to avoid tight loop
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
      }
    })();

    const stream = query({
      prompt,
      options: {
        canUseTool: async (toolName: string, toolInput: any): Promise<PermissionResult> => {
          console.log(`[Agent] Requesting approval for tool: ${toolName}`);
          const id = Math.random().toString(36).substring(2, 8).toLowerCase();

          await sendActivity("elicitation", `I specifically need your approval to use tool **${toolName}**. Reply "approve ${id}" to approve or "deny ${id}" to deny.\n\n\`\`\`\n${JSON.stringify(toolInput)}\n\`\`\``);

          return new Promise<PermissionResult>((resolve) => {
            pendingApprovals.set(id, { resolve, toolInput });
          });
        },
      },
    });

    for await (const message of stream) {
      switch (message.type) {
        case "assistant":
          if (message.message.content && message.message.content.length > 0) {
            const text = message.message.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
            if (text) {
              await sendActivity("thought", text);
            }
          }
          break;
        case "result":
          if (message.subtype === 'success') {
            await sendActivity("response", message.result);
          } else if (message.is_error) {
            const errorMsg = 'errors' in message ? message.errors.join(', ') : "Unknown error";
            await sendActivity("error", `Claude Code Error: ${errorMsg}`);
          }
          break;
      }
    }

    console.log("[Agent] Finished.");
    // Wait for logic to settle if needed, but here we are done.
  } catch (err: any) {
    console.error("[Agent] Error:", err);
    await sendActivity("error", err.toString());
    process.exit(1);
  }
}

main().catch(console.error);
