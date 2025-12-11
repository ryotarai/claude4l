import { spawn } from "child_process";
import { config } from "./config.js";

export interface Infra {
  startAgent(sessionId: string, items: any): Promise<void>;
}

export class LocalInfra implements Infra {
  async startAgent(sessionId: string, items: any): Promise<void> {
    console.log(`[LocalInfra] Starting agent for session ${sessionId}`);
    
    // In a real scenario, we would run the compiled agent code.
    // For this dev environment, we can run 'npx tsx src/agent/index.ts'
    
    // Pass arguments to the agent
    const args = [
      "src/agent/index.ts",
      "--sessionId", sessionId,
      "--serverUrl", config.PUBLIC_URL,
      "--payload", JSON.stringify(items)
    ];

    const child = spawn("npx", ["tsx", ...args], {
      stdio: "inherit", // Pipe output to parent for now to see logs
      env: { ...process.env },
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
