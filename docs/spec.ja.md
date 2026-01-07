# claude4linear

このツールはLinearからClaude Codeを呼び出し、作業を行うためのツール。

## できること

- LinearのIssue内でClaudeを呼び出せる
- LinearのIssueをClaudeにアサインする
- Claudeはローカル、Docker、GCEなど、様々な環境で実行される
- Claudeの結果をLinearに反映する
- Linearのドキュメントを参考にLinear for Agentsの標準的な動作を目指す
    - https://linear.app/developers/agents
    - https://github.com/linear/weather-bot

## 実装

サーバーとエージェントの構成を採用する。

- サーバー: メインのコンポーネント。LinearのWebhookを受け、Linearとのインタラクションを行う。infra（ローカル, Docker, GCE）を呼び出し、agent instanceを起動する
    - ローカルの場合は、直接agentコマンドを実行する
    - Dockerの場合は、agentのイメージをrun
    - GCEの場合は、新しいGCE instanceを作って、agentのイメージをrun
- エージェント: infraの中で起動されるコマンド。ClaudeのSDKを使って、Claude Codeを呼び出し、作業を行い、結果をサーバーに返す

### 技術スタック

- TypeScript
- Node
- Connect (protocol between server and agent)

## 参考ドキュメント

### Linear

- @docs/linear-for-agents.md
- https://linear.app/developers/agents
- https://linear.app/developers/agent-interaction
- https://linear.app/developers/aig
- https://linear.app/developers/agent-best-practices


### Claude Code

- https://platform.claude.com/docs/en/agent-sdk/overview
