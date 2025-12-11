## More context for Claude Code
- [ ] Done

Include title, description, and previous comments of the issue to the context for Claude Code

## GitHub integration
- [ ] Done

GitHub integration: [Generating a user access token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) in the server (this requires some redirection), and pass the token to the agent (GITHUB_TOKEN environment variable)

## Asking approval to the user
- [x] Done

1. The agent establishes and keeps a connection to the server. This connection is [server streaming](https://connectrpc.com/docs/node/implementing-services#streaming) so the server can send multiple messages to the agent.
2. Set canUseTool of the options for query() of Claude SDK
3. In canUseTool function, send a request to the server, and wait in the function.
4. The server sends "elicitation" activity to Linear
5. The user responds like `yes` or `no` (case-insensitive)
6. The server receives the response on webhook
7. The server recognizes if it's approved or denied.
8. The server sends the result to the agent, using the server streaming connection.
9. The agent returns the result from the canUseTool function.

## GCE infrastructure
- [ ] Done

Launch the agent on GCE. Add `docker run ...` command to the launch script.
