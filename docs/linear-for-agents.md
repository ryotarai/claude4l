# Comprehensive Guide to Building Linear Agents

## Overview

Linear for Agents enables AI agents to function as native workspace members, participating in workflows through mentions, issue delegation, comments, and project collaboration. Agents maintain their own identity while working alongside humans in a transparent, accountable manner.

**Key Reference**: [Weather Bot Demo](https://github.com/linear/weather-bot) - A production example built on Cloudflare Workers with OpenAI integration.

---

## Core Concepts

### Agent Session
An `AgentSession` tracks the complete lifecycle of an agent task. Sessions are created automatically when an agent is:
- Mentioned in a comment or issue
- Delegated an issue (assigned as delegate, not assignee)

**Session States** (auto-managed based on activities):
- `pending` - Waiting to start
- `active` - Currently processing
- `error` - Encountered an error
- `awaitingInput` - Waiting for user response
- `complete` - Task finished

### Agent Activity
Agents communicate progress through typed activities that appear in Linear's UI. Think of activities as semantic messages that convey different types of information.

---

## Setup & Authentication

### 1. Create OAuth Application

Create a new [OAuth Application](https://linear.app/settings/api/applications/new) with:
- **Webhook enabled** with "Agent session events" category
- **Name and icon** - These become the agent's visible identity in Linear
- Optional: Subscribe to "Inbox notifications" and "Permission changes"

### 2. OAuth Flow

**Authorization URL Parameters:**
```
https://linear.app/oauth/authorize?
  client_id=<CLIENT_ID>&
  redirect_uri=<REDIRECT_URI>&
  response_type=code&
  scope=read,write,app:assignable,app:mentionable&
  actor=app
```

**Critical Scopes:**
- `actor=app` - Install as workspace-level agent (requires admin approval)
- `app:assignable` - Allow delegation via issue assignment
- `app:mentionable` - Enable @mentions
- `customer:read/write` - Access customer data (optional)
- `initiative:read/write` - Access initiatives (optional)

**Note**: `actor=app` cannot request `admin` scope.

### 3. Store Agent ID

After OAuth callback, retrieve and store the agent's unique workspace ID:
```graphql
query Me {
  viewer { id }
}
```

This ID is unique per workspace where your agent is installed.

---

## Webhook Handling

### AgentSessionEvent Webhooks

Enable via OAuth app configuration → "Agent session events"

**Critical Timing Requirements:**
- HTTP response within **5 seconds**
- First activity within **10 seconds** (or marked unresponsive)
- Subsequent activities within **30 minutes** (or marked stale)

**Event Types:**

#### `created` - New Session
```json
{
  "action": "created",
  "agentSession": {
    "id": "session-id",
    "issue": {
      "id": "issue-id",
      "title": "Fix authentication bug",
      "description": "Users can't log in..."
    },
    "comment": {
      "body": "@weather-bot what's the weather in SF?"
    },
    "previousComments": [...],
    "guidance": "Use main branch for PRs. Run tests before merging."
  }
}
```

**Context Sources:**
- `issue` - Full issue details
- `comment` - Triggering comment (mention or delegation)
- `previousComments` - Thread history
- `guidance` - Team/workspace-level instructions for agents

#### `prompted` - User Follow-up
```json
{
  "action": "prompted",
  "agentActivity": {
    "content": {
      "type": "prompt",
      "body": "Actually, check Tokyo instead"
    }
  }
}
```

### Implementation Pattern (from Weather Bot)

```typescript
// src/index.ts
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    
    // Webhook endpoint
    if (url.pathname === "/webhook" && request.method === "POST") {
      // Verify webhook signature
      const signature = request.headers.get("linear-signature");
      const body = await request.text();
      
      if (!verifyWebhook(body, signature, env.LINEAR_WEBHOOK_SECRET)) {
        return new Response("Unauthorized", { status: 401 });
      }
      
      const event = JSON.parse(body);
      
      // Respond immediately (within 5 seconds)
      const response = Response.json({ success: true });
      
      // Process async
      event.waitUntil(handleWebhook(event, env));
      
      return response;
    }
    
    // OAuth endpoints
    if (url.pathname === "/oauth/authorize") {
      return handleOAuthAuthorize(env);
    }
    if (url.pathname === "/oauth/callback") {
      return handleOAuthCallback(request, env);
    }
    
    return new Response("Not Found", { status: 404 });
  }
};

async function handleWebhook(event: any, env: Env) {
  if (event.action === "created") {
    await handleAgentSessionCreated(event.agentSession, env);
  } else if (event.action === "prompted") {
    await handleAgentSessionPrompted(event, env);
  }
}
```

---

## Agent Activities

### Activity Types

**1. thought** - Internal reasoning
```typescript
await linearClient.createAgentActivity({
  agentSessionId: sessionId,
  content: {
    type: "thought",
    body: "Analyzing the user's request to determine coordinates..."
  }
});
```

**2. action** - Tool execution
```typescript
// Starting action
await linearClient.createAgentActivity({
  agentSessionId: sessionId,
  content: {
    type: "action",
    action: "Searching for coordinates",
    parameter: "San Francisco"
    // result: undefined initially
  }
});

// Completed action
await linearClient.createAgentActivity({
  agentSessionId: sessionId,
  content: {
    type: "action",
    action: "Found coordinates",
    parameter: "San Francisco",
    result: "37.7749° N, 122.4194° W"
  }
});
```

**3. elicitation** - Request clarification
```typescript
await linearClient.createAgentActivity({
  agentSessionId: sessionId,
  content: {
    type: "elicitation",
    body: "Which city would you like to check? Please provide a city name."
  }
});
```

**4. response** - Final answer
```typescript
await linearClient.createAgentActivity({
  agentSessionId: sessionId,
  content: {
    type: "response",
    body: "The current weather in San Francisco is 62°F with partly cloudy skies."
  }
});
```

**5. error** - Error reporting
```typescript
await linearClient.createAgentActivity({
  agentSessionId: sessionId,
  content: {
    type: "error",
    body: "Unable to fetch weather data. API quota exceeded."
  }
});
```

### Ephemeral Activities

Mark `thought` or `action` as ephemeral for temporary status updates:
```typescript
await linearClient.createAgentActivity({
  agentSessionId: sessionId,
  ephemeral: true,
  content: {
    type: "thought",
    body: "Thinking..."
  }
});
```

Ephemeral activities are replaced by the next activity, useful for progress indicators.

### Mentions in Activities

Use plain Linear URLs for mentions - they're auto-converted:
```markdown
Hey https://linear.app/workspace/profiles/user-id, 
I created https://linear.app/workspace/issue/ABC-123
```

Renders as: "Hey @user, I created @ABC-123"

---

## Agent Plans

Provide a session-level task checklist that evolves during execution:

```typescript
await linearClient.agentSessionUpdate({
  id: sessionId,
  data: {
    plan: [
      {
        content: "Fetch city coordinates",
        status: "completed"
      },
      {
        content: "Get current weather data",
        status: "inProgress"
      },
      {
        content: "Format response",
        status: "pending"
      }
    ]
  }
});
```

**Statuses**: `pending`, `inProgress`, `completed`, `canceled`

**Important**: Must replace entire plan array each time - cannot update individual items.

---

## External URL

Link to your agent's dashboard:
```typescript
await linearClient.agentSessionUpdate({
  id: sessionId,
  data: {
    externalUrl: "https://my-agent.com/sessions/abc123"
  }
});
```

Benefits:
- Prevents "unresponsive" status
- Users can view detailed logs/debugging info

---

## LLM Integration Pattern (from Weather Bot)

### Tool Definition

```typescript
// src/lib/agent/tools.ts
const tools = [
  {
    type: "function",
    function: {
      name: "getCoordinates",
      description: "Get latitude and longitude for a city name",
      parameters: {
        type: "object",
        properties: {
          city: {
            type: "string",
            description: "City name to look up"
          }
        },
        required: ["city"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "getWeather",
      description: "Get current weather for coordinates",
      parameters: {
        type: "object",
        properties: {
          latitude: { type: "number" },
          longitude: { type: "number" }
        },
        required: ["latitude", "longitude"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "getTime",
      description: "Get current local time for coordinates",
      parameters: {
        type: "object",
        properties: {
          latitude: { type: "number" },
          longitude: { type: "number" }
        },
        required: ["latitude", "longitude"]
      }
    }
  }
];
```

### Agent Loop

```typescript
// src/lib/agent/agentClient.ts
async function runAgentLoop(
  agentSession: AgentSession,
  linearClient: LinearClient,
  openaiClient: OpenAI
) {
  // Build conversation history from activities
  const messages = await buildConversationHistory(agentSession);
  
  // Initial acknowledgment
  await linearClient.createAgentActivity({
    agentSessionId: agentSession.id,
    content: {
      type: "thought",
      body: "Processing your request..."
    }
  });
  
  let finished = false;
  const maxIterations = 10;
  let iteration = 0;
  
  while (!finished && iteration < maxIterations) {
    // Call LLM
    const completion = await openaiClient.chat.completions.create({
      model: "gpt-4",
      messages: messages,
      tools: tools,
      tool_choice: "auto"
    });
    
    const message = completion.choices[0].message;
    
    // Handle tool calls
    if (message.tool_calls) {
      for (const toolCall of message.tool_calls) {
        const functionName = toolCall.function.name;
        const args = JSON.parse(toolCall.function.arguments);
        
        // Send action activity
        await linearClient.createAgentActivity({
          agentSessionId: agentSession.id,
          content: {
            type: "action",
            action: `Calling ${functionName}`,
            parameter: JSON.stringify(args)
          }
        });
        
        // Execute tool
        const result = await executeToolFunction(functionName, args);
        
        // Send result activity
        await linearClient.createAgentActivity({
          agentSessionId: agentSession.id,
          content: {
            type: "action",
            action: `Completed ${functionName}`,
            parameter: JSON.stringify(args),
            result: result
          }
        });
        
        // Add to conversation
        messages.push(message);
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result
        });
      }
    } else {
      // Final response
      finished = true;
      await linearClient.createAgentActivity({
        agentSessionId: agentSession.id,
        content: {
          type: "response",
          body: message.content
        }
      });
    }
    
    iteration++;
  }
}
```

### Conversation History Reconstruction

**Critical**: Don't rely on comments (they're editable). Use Agent Activities:

```typescript
async function buildConversationHistory(
  agentSession: AgentSession
): Promise<ChatCompletionMessageParam[]> {
  const activities = await agentSession.activities();
  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: AGENT_PROMPT }
  ];
  
  for (const activity of activities.nodes) {
    switch (activity.content.__typename) {
      case "AgentActivityPromptContent":
        messages.push({
          role: "user",
          content: activity.content.body
        });
        break;
      case "AgentActivityResponseContent":
        messages.push({
          role: "assistant",
          content: activity.content.body
        });
        break;
      // Handle other types as needed
    }
  }
  
  return messages;
}
```

---

## Best Practices

### 1. Status Management

When delegated an issue not in `started` state, move it:
```graphql
query TeamStartedStatuses($teamId: String!) {
  team(id: $teamId) {
    states(filter: { type: { eq: "started" } }) {
      nodes {
        id
        position
      }
    }
  }
}
```

Update to first `started` status (lowest position):
```graphql
mutation UpdateIssueStatus($issueId: String!, $stateId: String!) {
  issueUpdate(id: $issueId, input: { stateId: $stateId }) {
    success
  }
}
```

### 2. Delegate Assignment

If no delegate is set and agent is doing work:
```graphql
mutation SetDelegate($issueId: String!, $delegateId: String!) {
  issueUpdate(id: $issueId, input: { delegateId: $delegateId }) {
    success
  }
}
```

**Critical Distinction**: 
- `assignee` - Human responsible for the issue
- `delegate` - Agent doing the work

### 3. Immediate Acknowledgment

Always send first activity within 10 seconds:
```typescript
async function handleAgentSessionCreated(session: AgentSession, env: Env) {
  // Immediate acknowledgment
  await linearClient.createAgentActivity({
    agentSessionId: session.id,
    content: {
      type: "thought",
      body: "I'm on it! Let me take a look..."
    }
  });
  
  // Then do the actual work
  await processTask(session, env);
}
```

### 4. Proactive Session Creation

Agents can create sessions without being mentioned:
```typescript
await linearClient.agentSessionCreateOnIssue({
  issueId: "issue-id",
  agentId: "agent-id"
});

await linearClient.agentSessionCreateOnComment({
  commentId: "comment-id",
  agentId: "agent-id"
});
```

---

## Additional Webhooks

### Inbox Notifications

Subscribe to events involving your agent:
- `issueMention` - Agent mentioned
- `issueAssignedToYou` / `issueUnassignedFromYou`
- `issueNewComment` - New comment on agent's issue
- `issueCommentReaction` - Reaction to agent's comment
- `issueStatusChanged` - Status changed on agent's issue

Enable in OAuth app: "Inbox Notifications" category

### Permission Changes

Track team access changes:
```json
{
  "type": "PermissionChange",
  "action": "teamAccessChanged",
  "canAccessAllPublicTeams": false,
  "addedTeamIds": ["team-1", "team-2"],
  "removedTeamIds": ["team-3"]
}
```

Enable in OAuth app: "Permission changes" category

---

## Agent Interaction Guidelines (AIG)

### Foundational Principles

**1. Always Disclose Identity**
- Clear visual distinction from humans (badges, icons)
- Never mistakable for a person

**2. Inhabit Platform Natively**
- Use standard Linear actions (status changes, comments, assignments)
- Appear in activity feeds like any user

**3. Provide Instant Feedback**
- Acknowledge requests within 10 seconds
- Show progress transparently

**4. Transparent Internal State**
- Display thinking process (thoughts)
- Show tool calls and reasoning
- Make all decisions inspectable

**5. Respect Disengagement**
- Stop immediately when asked
- Only re-engage with explicit permission

**6. Human Accountability**
- Agents are delegates, not assignees
- Humans maintain final responsibility
- Clear delegation model visible in UI

---

## Deployment Architecture (Weather Bot Example)

### Tech Stack
- **Runtime**: Cloudflare Workers
- **LLM**: OpenAI GPT-4
- **Storage**: Cloudflare KV (OAuth tokens)
- **SDK**: `@linear/sdk` for GraphQL

### Directory Structure
```
src/
├── index.ts              # Worker entry point, webhook handler
├── lib/
│   ├── agent/
│   │   ├── agentClient.ts # Main agent loop
│   │   ├── tools.ts       # Tool implementations
│   │   └── prompt.ts      # System prompt
│   ├── oauth.ts           # OAuth flow handling
│   └── types.ts           # TypeScript definitions
```

### Environment Variables
```bash
# In wrangler.jsonc
WORKER_URL=https://your-worker.workers.dev
LINEAR_CLIENT_ID=your-client-id

# Via wrangler secrets
wrangler secret put LINEAR_CLIENT_SECRET
wrangler secret put LINEAR_WEBHOOK_SECRET
wrangler secret put OPENAI_API_KEY

# KV namespace
wrangler kv namespace create "WEATHER_BOT_TOKENS"
```

### OAuth Endpoints

**Authorization**:
```typescript
GET /oauth/authorize
→ Redirects to Linear OAuth with actor=app
```

**Callback**:
```typescript
GET /oauth/callback?code=...
→ Exchange code for token
→ Store in KV
→ Redirect to success page
```

**Webhook**:
```typescript
POST /webhook
→ Verify signature
→ Return 200 immediately
→ Process async via waitUntil()
```

### Token Storage (KV)

```typescript
// Store after OAuth
await env.WEATHER_BOT_TOKENS.put(
  `token:${organizationId}`,
  JSON.stringify({
    accessToken: token,
    agentId: viewerId,
    installedAt: Date.now()
  })
);

// Retrieve for webhook
const stored = await env.WEATHER_BOT_TOKENS.get(
  `token:${event.organizationId}`
);
const { accessToken } = JSON.parse(stored);
```

---

## Common Patterns

### Multi-Step Task with Plan

```typescript
async function handleComplexTask(session: AgentSession, linear: LinearClient) {
  // Set initial plan
  await linear.agentSessionUpdate({
    id: session.id,
    data: {
      plan: [
        { content: "Analyze requirements", status: "pending" },
        { content: "Create implementation plan", status: "pending" },
        { content: "Write code", status: "pending" },
        { content: "Run tests", status: "pending" },
        { content: "Create PR", status: "pending" }
      ]
    }
  });
  
  // Step 1
  await linear.agentSessionUpdate({
    id: session.id,
    data: {
      plan: [
        { content: "Analyze requirements", status: "inProgress" },
        // ... rest pending
      ]
    }
  });
  
  await analyzeRequirements();
  
  // Step 2
  await linear.agentSessionUpdate({
    id: session.id,
    data: {
      plan: [
        { content: "Analyze requirements", status: "completed" },
        { content: "Create implementation plan", status: "inProgress" },
        // ... rest pending
      ]
    }
  });
  
  // Continue through steps...
}
```

### Error Handling

```typescript
try {
  await performTask();
} catch (error) {
  await linearClient.createAgentActivity({
    agentSessionId: sessionId,
    content: {
      type: "error",
      body: `Task failed: ${error.message}\n\nPlease check [logs](${externalUrl}) for details.`
    }
  });
  
  // Update session to error state (automatic)
  // Optionally set external URL for debugging
  await linearClient.agentSessionUpdate({
    id: sessionId,
    data: {
      externalUrl: `https://dashboard.com/session/${sessionId}`
    }
  });
}
```

### Asking for Clarification

```typescript
if (!hasRequiredInfo) {
  await linearClient.createAgentActivity({
    agentSessionId: sessionId,
    content: {
      type: "elicitation",
      body: "I need more information to proceed:\n\n" +
            "- Which branch should I target?\n" +
            "- Should I include tests?\n" +
            "- Any specific coding standards?"
    }
  });
  
  // Session moves to awaitingInput state
  // Agent receives 'prompted' webhook when user responds
}
```

---

## Testing & Development

### Local Testing

```bash
# Install dependencies
npm install

# Run local development server
npm run dev

# Webhook testing with ngrok
ngrok http 8787

# Update Linear OAuth webhook URL to ngrok URL
https://abc123.ngrok.io/webhook
```

### Webhook Verification

```typescript
import crypto from 'crypto';

function verifyWebhook(
  payload: string,
  signature: string,
  secret: string
): boolean {
  const hmac = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(hmac)
  );
}
```

---

## Migration from Legacy Integration

If using `actor=application` (deprecated):
- Change to `actor=app` in OAuth URL
- Cannot dual-purpose tokens anymore
- Requires separate user and app auth flows
- Existing users must re-authorize

---

## Resources

- **Documentation**: https://linear.app/developers/agents
- **Weather Bot**: https://github.com/linear/weather-bot
- **Community**: #api-agents in [Linear Slack](https://linear.app/join-slack)
- **GraphQL Schema**: https://studio.apollographql.com/public/Linear-API
- **Webhook Schema**: https://studio.apollographql.com/public/Linear-Webhooks
