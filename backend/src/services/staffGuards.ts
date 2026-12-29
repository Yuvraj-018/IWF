import { Role } from "../models/Role.js";
import type { IAdmin } from "../models/Admin.js";
import { isValidPermission } from "../config/permissions.js";
import { holds, resolveAdminPermissions, type AdminUserContext } from "../middlewares/rbac.js";

export interface Refusal {
  status: 400 | 403;
  message: string;
  unheldPermissions?: string[];
}

type Rights = { roles?: string[]; directPermissions?: { grant?: string[]; deny?: string[] } };

const isList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Permissions from the list that this person does not hold themselves ("*" means every permission). */
export const unheldBy = (actor: AdminUserContext | undefined, permissions: Iterable<string>): string[] =>
  [...new Set(permissions)].filter((p) => !holds(actor, p));

/** Permission names must be ones the portal knows, and nobody can hand out more than they hold. */
export function refusePermissions(actor: AdminUserContext | undefined, permissions: unknown): Refusal | null {
  if (!isList(permissions)) return { status: 400, message: "Permissions must be a list." };
  const unknown = permissions.filter((p) => !isValidPermission(p));
  if (unknown.length) return { status: 400, message: `Unknown permission: ${unknown.join(", ")}` };
  const unheld = unheldBy(actor, permissions);
  return unheld.length
    ? { status: 403, message: "Escalation guard violation: You cannot give permissions you do not hold yourself.", unheldPermissions: unheld }
    : null;
}

/** Roles must exist, and what they and the direct permissions add up to may not exceed what this person holds. */
export async function refuseRights(actor: AdminUserContext | undefined, rights: Rights): Promise<Refusal | null> {
  const { roles = [], directPermissions } = rights;
  if (!isList(roles) || !roles.length) return { status: 400, message: "Choose at least one role." };
  const known = new Set(await Role.distinct("key", { key: { $in: roles } }));
  const missing = roles.filter((r) => !known.has(r));
  if (missing.length) return { status: 400, message: `Unknown role: ${missing.join(", ")}` };
  const { grant = [], deny = [] } = directPermissions || {};
  const wrong = refusePermissions(actor, grant);
  if (wrong) return wrong;
  if (!isList(deny)) return { status: 400, message: "Permissions must be a list." };
  const { permissions } = await resolveAdminPermissions({ roles, directPermissions: { grant, deny } } as unknown as IAdmin);
  const unheld = unheldBy(actor, permissions);
  return unheld.length
    ? { status: 403, message: "Escalation guard violation: You cannot give roles or permissions you do not hold yourself.", unheldPermissions: unheld }
    : null;
}

/** Accounts with more rights than one's own (such as a Super Admin's) are out of reach: no reset, sign-out or change. */
export async function refuseTarget(actor: AdminUserContext | undefined, target: IAdmin): Promise<Refusal | null> {
  if (actor?.id === target._id.toString()) return null;
  const { permissions } = await resolveAdminPermissions(target);
  return unheldBy(actor, permissions).length
    ? { status: 403, message: "This account has more rights than yours. Only a Super Admin can change it." }
    : null;
}
