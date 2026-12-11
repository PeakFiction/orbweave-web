/* Who may do what inside one workspace. Pure functions: no storage, no clock, so they are easy to test.
   Levels, highest first:
     owner       the person who runs the site: every workspace, every account, no limits
     superadmin  made the workspace (or was handed it): everything, including deleting it and appointing admins
     admin       everything a superadmin can do except delete the workspace or appoint/remove admins
     member      holds a custom role (Editor and Viewer are the two that exist from the start) with its own switches */

export const WRITE_PERMS = ['create', 'update', 'delete', 'structure'];
export const PERM_LABELS = {
  create: 'Add entries', update: 'Edit entries and their connections', delete: 'Delete entries', structure: 'Change categories, connection types, filters, viewpoints and settings',
  approve: 'Approve or reject other people’s changes', needsApproval: 'Changes wait for approval',
};
const ALL = { create: true, update: true, delete: true, structure: true, approve: true, needsApproval: false };
const NONE = { create: false, update: false, delete: false, structure: false, approve: false, needsApproval: false };

export const defaultRoles = () => ({
  editor: { name: 'Editor', perms: { create: true, update: true, delete: true, structure: true, approve: false, needsApproval: true } },
  viewer: { name: 'Viewer', perms: { ...NONE } },
});
export const MAX_ROLES = 12;

export function cleanPerms(p) {
  p = p && typeof p === 'object' ? p : {};
  const out = {}; for (const k of [...WRITE_PERMS, 'approve', 'needsApproval']) out[k] = p[k] === true;
  return out;
}
export const cleanRoleName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

/* the access one account has in one workspace, or null for none */
export function accessOf(acct, acl) {
  if (acct && acct.isOwner) return { level: 'owner', roleId: 'owner', roleName: 'Owner', perms: { ...ALL } };
  if (!acct || !acl) return null;
  if (acl.superadmin === acct.username) return { level: 'superadmin', roleId: 'superadmin', roleName: 'Superadmin', perms: { ...ALL } };
  const rid = acl.members && acl.members[acct.username]; if (!rid) return null;
  if (rid === 'admin') return { level: 'admin', roleId: 'admin', roleName: 'Admin', perms: { ...ALL } };
  const role = acl.roles && acl.roles[rid]; if (!role) return null;
  return { level: 'member', roleId: rid, roleName: role.name, perms: cleanPerms(role.perms) };
}
export const LINK_ACCESS = { level: 'member', roleId: 'link', roleName: 'View link', perms: { ...NONE } };

export const isAdminLevel = a => !!a && (a.level === 'owner' || a.level === 'superadmin' || a.level === 'admin');
export const canApprove = a => !!a && (isAdminLevel(a) || a.perms.approve);
export const anyWrite = a => !!a && WRITE_PERMS.some(k => a.perms[k]);
export const canWriteDirect = a => !!a && (isAdminLevel(a) || (anyWrite(a) && !a.perms.needsApproval));
export const canPropose = a => !!a && !isAdminLevel(a) && anyWrite(a) && a.perms.needsApproval;
export const canDeleteWs = a => !!a && (a.level === 'owner' || a.level === 'superadmin');
export const canAppoint = a => !!a && (a.level === 'owner' || a.level === 'superadmin');

export const publicAccess = a => a && ({ level: a.level, role: a.roleId, roleName: a.roleName, perms: a.perms, admin: isAdminLevel(a), approve: canApprove(a), direct: canWriteDirect(a), propose: canPropose(a), canDelete: canDeleteWs(a), canAppoint: canAppoint(a) });

/* which permission a model operation needs */
export function opNeeds(op) {
  if (op.k === 'entry') return op.op === 'add' ? 'create' : op.op === 'delete' ? 'delete' : 'update';
  return 'structure';
}
const WORD = { create: 'add entries', update: 'edit entries', delete: 'delete entries', structure: 'change categories, connection types, filters, viewpoints or settings' };
/* '' when every operation is allowed, otherwise a sentence for the person */
export function checkOps(ops, perms) {
  const bad = new Set();
  for (const o of ops) { const n = opNeeds(o); if (!perms[n]) bad.add(n); }
  if (!bad.size) return '';
  return 'Your role cannot ' + [...bad].map(n => WORD[n]).join(' or ') + '.';
}

/* may `actor` give `target` (currently holding `current`) the role `next`? Returns '' or the reason it is refused. */
export function roleChangeProblem(actor, current, next) {
  if (!actor) return 'Sign in first.';
  if (current === 'superadmin') return 'The superadmin role is handed over with "Make superadmin", it cannot be changed here.';
  if (next === 'superadmin') return 'Use "Make superadmin" to hand the workspace over.';
  if (actor.level === 'owner' || actor.level === 'superadmin') return '';
  if (actor.level === 'admin') {
    if (current === 'admin') return 'Only the superadmin can change an admin.';
    if (next === 'admin') return 'Only the superadmin can make someone an admin.';
    return '';
  }
  return 'Your role does not allow that.';
}
