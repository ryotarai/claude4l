import fs from "fs/promises";
import path from "path";
import { config } from "./config.js";

const CREDS_PATH = path.join(process.cwd(), "tmp/creds.json");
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

export async function saveToken(tokenData: TokenData): Promise<void> {
  // Calculate expires_at if not present, based on expires_in
  if (!tokenData.expires_at && typeof tokenData.expires_in === 'number') {
    tokenData.expires_at = Date.now() + (tokenData.expires_in * 1000);
  }

  await fs.mkdir("tmp", { recursive: true });
  await fs.writeFile(CREDS_PATH, JSON.stringify(tokenData, null, 2));
  console.log("Token saved to tmp/creds.json");
}

export async function getAccessToken(): Promise<string> {
  let credsContent: string;
  try {
    credsContent = await fs.readFile(CREDS_PATH, "utf-8");
  } catch (error) {
    throw new Error("No credentials found. Please authenticate via /oauth/authorize first.");
  }

  let tokenData: TokenData;
  try {
    tokenData = JSON.parse(credsContent);
  } catch (error) {
    throw new Error("Failed to parse credentials file.");
  }

  if (!tokenData.access_token) {
    throw new Error("No access token found in credentials.");
  }

  // Check if expired or about to expire
  if (tokenData.expires_at) {
    const timeUntilExpiry = tokenData.expires_at - Date.now();
    if (timeUntilExpiry < TOKEN_BUFFER_MS) {
      console.log(`Token expiring soon (in ${Math.round(timeUntilExpiry / 1000)}s). Refreshing...`);
      return await refreshAccessToken(tokenData);
    }
  } else {
    // If we don't have expires_at, we can't be sure if it's valid.
    // If we have a refresh token, it's safer to refresh it to get a valid expires_at and ensures we don't use an expired token.
    if (tokenData.refresh_token) {
      console.log("Token has no expiration data. Refreshing to ensure validity...");
      return await refreshAccessToken(tokenData);
    } else {
      console.warn("Token has no expiration data and no refresh token. Assuming valid (risky).");
    }
  }

  return tokenData.access_token;
}

async function refreshAccessToken(currentTokenData: TokenData): Promise<string> {
  if (!currentTokenData.refresh_token) {
    throw new Error("Cannot refresh token: No refresh_token available.");
  }

  console.log("Attempting to refresh access token...");
  const response = await fetch("https://api.linear.app/oauth/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      refresh_token: currentTokenData.refresh_token,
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

  // Merge new data with old data (in case refresh response doesn't return everything, though usually it returns a new set)
  // Usually refresh response contains access_token, expires_in, token_type, scope, and optionally a NEW refresh_token.
  const updatedTokenData = {
    ...currentTokenData, // Keep old data (like refresh_token if not rotated)
    ...newTokenData,     // Overwrite with new data
  };

  // Recalculate expires_at
  if (typeof newTokenData.expires_in === 'number') {
    updatedTokenData.expires_at = Date.now() + (newTokenData.expires_in * 1000);
  }

  await saveToken(updatedTokenData);

  return updatedTokenData.access_token;
}
