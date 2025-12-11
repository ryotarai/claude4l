// Basic types for communication between Agent and Server
// We will use a simple JSON-over-HTTP or Connect-Web approach, but for now let's define the interfaces.

export interface AgentWorkRequest {
  sessionId: string;
  issueId: string;
  issueTitle: string;
  issueDescription: string;
  comments: { user: string; body: string }[];
}

export interface AgentActivityRequest {
  sessionId: string;
  activity: {
    type: "thought" | "elicitation" | "action" | "response" | "error";
    body?: string; // Markdown supported
    action?: string; // For type="action"
    parameter?: string; // For type="action"
    result?: string; // For type="action" (after completion)
  };
}

// In a real Connect app, we would use Protobuf. 
// For this MVP, since we are using TypeScript on both ends, we can potentially just share types 
// or use a simple REST client on the Agent side and Fastify handlers on the Server.
// However, the spec said "Connect".

// Let's assume we use standard HTTP/JSON for simplicity in this MVP iteration unless strictly required to use .proto files.
// Using @connectrpc/connect usually implies .proto files and code generation (`buf`).
// To avoid `buf` setup complexity right now (unless user has it), I will stick to standard Fastify routes for the Agent->Server communication 
// mimicking a service, OR I can use a simple tRPC-like or just direct HTTP calls.

// Given the "Connect (protocol)" requirement, I should probably do it "right" or close to it, 
// but without `buf` installed, I can't generate code.
// I will define the payload structures here.
