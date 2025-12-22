import { LinearClient } from "@linear/sdk";
import { config } from "./config.js";
import { getStorage } from "./storage/factory.js";
import { Installation } from "./storage/types.js";

const TOKEN_BUFFER_MS = 5 * 60 * 1000; // 5 minutes

export interface TokenData {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  expires_at?: number;
  token_type?: string;
  scope?: string;
  [key: string]: any;
}

export async function saveToken(tokenData: TokenData, linearOrganizationId?: string): Promise<void> {
  // Calculate expires_at if not present, based on expires_in
  let expiresAt = tokenData.expires_at;
  if (!expiresAt && typeof tokenData.expires_in === 'number') {
    expiresAt = Date.now() + (tokenData.expires_in * 1000);
  }

  let orgId = linearOrganizationId;
  if (!orgId) {
    // Fetch organization ID if not provided
    try {
      const client = new LinearClient({ accessToken: tokenData.access_token });
      const org = await client.organization;
      orgId = org.id;
    } catch (e) {
      console.error("Failed to fetch organization details:", e);
      throw new Error("Could not determine Linear Organization ID from token.");
    }
  }

  const storage = getStorage();
  await storage.saveInstallation({
    linearOrganizationId: orgId,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresAt: expiresAt,
  });
  console.log(`Token saved for organization ${orgId}`);
}

export async function getAccessToken(linearOrganizationId?: string): Promise<string> {
  const storage = getStorage();

  let installation: Installation | null = null;

  if (linearOrganizationId) {
    installation = await storage.getInstallation(linearOrganizationId);
  } else {
    // Legacy/Dev fallback: try to get ANY installation if org ID not specified
    // This is risky for multi-tenant but okay for local dev with single user
    // Since we don't have a 'getAll' method yet, we might have issues if we strictly need orgId.
    // However, for RY-41 we want to support multiple installations, so we should enforce orgId where possible.
    // For now, let's throw if orgId is missing, unless we want to hack it.
    // But wait, the previous implementation just read a file.
    // I can modify Storage interface to `listInstallations` or similar, but let's stick to the plan.
    // If we are testing locally and only have one, we can query the DB directly if needed, but better to fix call sites.
    console.warn("getAccessToken called without linearOrganizationId. This usage is deprecated.");
    try {
      // Quick hack for dev: assuming single tenant for simple dev workflows if not passed
      // This requires exposing the DB or adding 'getFirst' to storage. 
      // Let's add 'getAnyInstallation' to Storage or similar? No, let's keep it clean.
      // I will throw an error and force call sites to be updated, which is part of the plan.
      throw new Error("linearOrganizationId is required to retreive access token.");
    } catch (e) {
      // If we really need fallback, we could query SQLite directly here but that breaks abstraction.
      throw e;
    }
  }

  if (!installation) {
    throw new Error(`No credentials found for organization ${linearOrganizationId}.`);
  }

  // Check if expired or about to expire
  if (installation.expiresAt) {
    const timeUntilExpiry = installation.expiresAt - Date.now();
    if (timeUntilExpiry < TOKEN_BUFFER_MS) {
      console.log(`Token for ${installation.linearOrganizationId} expiring soon. Refreshing...`);
      return await refreshAccessToken(installation);
    }
  } else {
    if (installation.refreshToken) {
      console.log("Token has no expiration data. Refreshing to ensure validity...");
      return await refreshAccessToken(installation);
    }
  }

  return installation.accessToken;
}

async function refreshAccessToken(installation: Installation): Promise<string> {
  if (!installation.refreshToken) {
    throw new Error("Cannot refresh token: No refresh_token available.");
  }

  console.log("Attempting to refresh access token...");
  const response = await fetch("https://api.linear.app/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      refresh_token: installation.refreshToken,
      client_id: config.LINEAR_CLIENT_ID,
      client_secret: config.LINEAR_CLIENT_SECRET,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("Token refresh failed:", errorText);
    throw new Error(`Failed to refresh token: ${errorText}`);
  }

  const newTokenData = await response.json() as TokenData;
  console.log("Token refreshed successfully.");

  await saveToken(newTokenData, installation.linearOrganizationId);

  return newTokenData.access_token;
}
