
import { create } from "@bufbuild/protobuf";
import { ConnectRouter, HandlerContext } from "@connectrpc/connect";
import { AgentActivity, AgentService, ConnectRequest, ConnectResponse, ConnectResponseSchema } from "../gen/agent/v1/agent_pb.js";

type StreamController = {
  enqueue: (response: ConnectResponse) => void;
  close: () => void;
};

class StreamManager {
  private streams: Map<string, StreamController> = new Map();
  private issueToSession: Map<string, string> = new Map();
  private sessionToOrg: Map<string, string> = new Map();

  registerIssue(issueId: string, sessionId: string) {
    this.issueToSession.set(issueId, sessionId);
    console.log(`[RPC] Linked issue ${issueId} to session ${sessionId}`);
  }

  getSessionByIssue(issueId: string) {
    return this.issueToSession.get(issueId);
  }

  registerSessionOrganization(sessionId: string, organizationId: string) {
    this.sessionToOrg.set(sessionId, organizationId);
    console.log(`[RPC] Linked session ${sessionId} to organization ${organizationId}`);
  }

  getSessionOrganization(sessionId: string) {
    return this.sessionToOrg.get(sessionId);
  }

  register(sessionId: string, controller: StreamController) {
    this.streams.set(sessionId, controller);
    console.log(`[RPC] Registered stream for session ${sessionId}`);
  }

  unregister(sessionId: string) {
    this.streams.delete(sessionId);
    console.log(`[RPC] Unregistered stream for session ${sessionId}`);
  }

  sendActivity(sessionId: string, activity: AgentActivity, type: "elicitation" | "result") {
    const stream = this.streams.get(sessionId);
    if (!stream) {
      console.warn(`[RPC] No active stream for session ${sessionId}`);
      return false;
    }

    const response = create(ConnectResponseSchema, {
      type: type === "elicitation"
        ? { case: "elicitation", value: activity }
        : { case: "result", value: activity }
    });

    stream.enqueue(response);
    return true;
  }
}

export const streamManager = new StreamManager();

export default (router: ConnectRouter) =>
  router.service(AgentService, {
    async *connect(req: ConnectRequest, context: HandlerContext) {
      console.log(`[RPC] Agent connected: ${req.sessionId}`);

      const streamQueue: ConnectResponse[] = [];
      let resolveQueue: (() => void) | null = null;
      let isClosed = false;

      const controller: StreamController = {
        enqueue: (res) => {
          if (isClosed) return;
          streamQueue.push(res);
          resolveQueue?.();
        },
        close: () => {
          isClosed = true;
          resolveQueue?.();
        }
      };

      streamManager.register(req.sessionId, controller);

      try {
        // Keep stream open
        while (!isClosed && !context.signal.aborted) {
          if (streamQueue.length > 0) {
            yield streamQueue.shift()!;
          } else {
            // Wait for next item
            await new Promise<void>(resolve => { resolveQueue = resolve; });
            resolveQueue = null;
          }
        }
      } finally {
        streamManager.unregister(req.sessionId);
      }
    },
  });
