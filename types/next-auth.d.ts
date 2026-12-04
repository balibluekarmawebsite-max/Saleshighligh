import type { DefaultSession } from "next-auth";
import type { UserRole } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      assignedProperties: string[];
      canManageQr: boolean;
      canAccessMarketingOs: boolean;
      marketingOsSections: string[];
    } & DefaultSession["user"];
  }

  interface User {
    role?: UserRole;
    assignedProperties?: string[];
    canManageQr?: boolean;
    canAccessMarketingOs?: boolean;
    marketingOsSections?: string[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    assignedProperties?: string[];
    canManageQr?: boolean;
    canAccessMarketingOs?: boolean;
    marketingOsSections?: string[];
  }
}
