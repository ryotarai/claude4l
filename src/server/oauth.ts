import fs from "fs/promises";
import { Hono } from "hono";
import path from "path";
import { config } from "./config.js";

export function registerOAuthRoutes(app: Hono) {
  app.get("/oauth/authorize", async (c) => {
    const params = new URLSearchParams({
        client_id: config.LINEAR_CLIENT_ID,
        redirect_uri: `${config.PUBLIC_URL}/oauth/callback`,
        response_type: 'code',
        scope: 'read,write,app:assignable,app:mentionable',
        actor: 'app'
    });
    return c.redirect(`https://linear.app/oauth/authorize?${params.toString()}`);
  });

  app.get("/oauth/callback", async (c) => {
    const code = c.req.query('code');
    
    if (!code) {
      return c.json({ error: "Missing code parameter" }, 400);
    }
    
    console.log("Received OAuth code:", code);

    const response = await fetch("https://api.linear.app/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        code,
        redirect_uri: `${config.PUBLIC_URL}/oauth/callback`,
        client_id: config.LINEAR_CLIENT_ID,
        client_secret: config.LINEAR_CLIENT_SECRET,
        grant_type: "authorization_code",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("OAuth token exchange failed:", errorText);
      return c.json({ error: "Failed to exchange code for token", details: errorText }, 500);
    }

    const tokenData = await response.json();
    console.log("OAuth token exchanged successfully:", tokenData);

    await fs.mkdir("tmp", { recursive: true });
    await fs.writeFile(
      path.join(process.cwd(), "tmp/creds.json"),
      JSON.stringify(tokenData, null, 2)
    );
    console.log("OAuth credentials saved to tmp/creds.json");

    return c.json({ success: true, message: "OAuth callback received. Check server logs." });
  });
}
