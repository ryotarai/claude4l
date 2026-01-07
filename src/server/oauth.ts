import { Hono } from "hono";
import { config } from "./config.js";
import { saveToken, TokenData } from "./token.js";

export function registerOAuthRoutes(app: Hono) {
  app.get("/oauth/authorize", async (c) => {
    const params = new URLSearchParams({
      client_id: config.linear.oauth.clientId,
      redirect_uri: `${config.server.publicUrl}/oauth/callback`,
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
        redirect_uri: `${config.server.publicUrl}/oauth/callback`,
        client_id: config.linear.oauth.clientId,
        client_secret: config.linear.oauth.clientSecret,
        grant_type: "authorization_code",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("OAuth token exchange failed:", errorText);
      return c.json({ error: "Failed to exchange code for token", details: errorText }, 500);
    }

    const tokenData = await response.json() as unknown as TokenData;
    console.log("OAuth token exchanged successfully.");

    await saveToken(tokenData);

    return c.json({ success: true, message: "OAuth callback received. Check server logs." });
  });
}
