export const ORG_ROLES = ["org_admin", "bd_manager", "procurement_analyst", "sales_executive", "viewer"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const ROLE_LABELS: Record<OrgRole, string> = {
  org_admin: "Administrator",
  bd_manager: "Business Development Manager",
  procurement_analyst: "Procurement Analyst",
  sales_executive: "Sales Executive",
  viewer: "Read-only Viewer",
};

export type Permission =
  | "read"
  | "write"            // create/edit working records (matches, CRM, notes, tasks, documents)
  | "delete"
  | "profile.edit"     // company capability profile
  | "members.manage"
  | "settings.manage"
  | "outreach.approve"
  | "sources.manage";  // platform administrators only

const MATRIX: Record<OrgRole, Permission[]> = {
  org_admin: ["read", "write", "delete", "profile.edit", "members.manage", "settings.manage", "outreach.approve"],
  bd_manager: ["read", "write", "delete", "profile.edit", "outreach.approve"],
  procurement_analyst: ["read", "write"],
  sales_executive: ["read", "write"],
  viewer: ["read"],
};

export function can(role: OrgRole | null | undefined, perm: Permission, isPlatformAdmin = false): boolean {
  if (isPlatformAdmin) return true;
  if (!role) return false;
  return MATRIX[role].includes(perm);
}

export class ForbiddenError extends Error {
  status = 403;
  constructor(message = "You do not have permission to perform this action") {
    super(message);
  }
}

export function assertCan(role: OrgRole | null | undefined, perm: Permission, isPlatformAdmin = false) {
  if (!can(role, perm, isPlatformAdmin)) throw new ForbiddenError();
}
