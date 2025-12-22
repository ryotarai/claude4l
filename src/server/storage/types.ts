export interface Installation {
  linearOrganizationId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  // Primary key can be organizationId for now as we don't expect multiple installations for the same org
  // But Drizzle schema might want a separate ID. Let's stick to orgId as unique key.
}

export interface Storage {
  saveInstallation(installation: Installation): Promise<void>;
  getInstallation(linearOrganizationId: string): Promise<Installation | null>;
  updateInstallation(linearOrganizationId: string, data: Partial<Installation>): Promise<void>;
}
