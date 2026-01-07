import { spawn } from "child_process";
import { config } from "./config.js";

export interface Infra {
  startAgent(sessionId: string, items: any, token: string): Promise<void>;
}

export class LocalInfra implements Infra {
  async startAgent(sessionId: string, items: any, token: string): Promise<void> {
    console.log(`[LocalInfra] Starting agent for session ${sessionId}`);

    // In a real scenario, we would run the compiled agent code.
    // For this dev environment, we can run 'npx tsx src/agent/index.ts'

    // Pass arguments to the agent
    const args = [
      "src/agent/index.ts",
      "--sessionId", sessionId,
      "--serverUrl", config.server.publicUrl,
      "--payload", JSON.stringify(items)
    ];

    const child = spawn("npx", ["tsx", ...args], {
      stdio: "inherit", // Pipe output to parent for now to see logs
      env: {
        ...process.env,
        ...config.infra.local?.env,
        LINEAR_API_KEY: token, // Pass the token as env var for the agent process
        LINEAR_TOKEN: token      // Redundant but safe
      },
    });

    child.on("error", (err) => {
      console.error(`[LocalInfra] Failed to start agent: ${err}`);
    });

    child.on("exit", (code) => {
      console.log(`[LocalInfra] Agent exited with code ${code}`);
    });
  }
}

// Factory to get the correct infra
export function getInfra(): Infra {
  // logic to choose infra based on config or env
  return new LocalInfra();
}
