// Shared permission resolver for the existing Role & Permissions settings.
// Individual user values override role defaults, including explicit false values.
const MODULE_ALIASES = {
  'Admission': 'Students',
  'Examinations': 'Results & Report Cards',
  'Fee Collection': 'Fee Collection',
  'Fee Structure': 'Fee Collection',
  'Fee Dues': 'Student Ledger',
  'Fee Receipts': 'Fee Collection',
  'Discount & Scholarship': 'Fee Collection',
  'Expenses': 'Fee Collection',
  'Financial Reports': 'Fee Collection',
  'Homework Updates': 'Homework',
  'Student Portal': 'Dashboard',
};

const DEFAULT_VIEW = {
  parent: ['Dashboard','Students','Attendance','Results & Report Cards','Homework','Timetable','Parent Portal','Notices'],
  student: ['Dashboard','Attendance','Results & Report Cards','Homework','Timetable','Notices'],
};

export function permissionModuleName(name) {
  return MODULE_ALIASES[name] || name;
}

function readView(entry) {
  if (!entry || typeof entry !== 'object') return undefined;
  if (Object.prototype.hasOwnProperty.call(entry, 'View')) return entry.View === true;
  if (Object.prototype.hasOwnProperty.call(entry, 'view')) return entry.view === true;
  return undefined;
}

export function canAccessModule({ role, moduleName, permissionDoc, uid, legacyTeacherPermissions }) {
  if (!role || role === 'superadmin' || role === 'schooladmin') return true;
  if (permissionDoc?.__loadError === true) return false;

  const key = permissionModuleName(moduleName);
  const roleKey = String(role).toLowerCase();
  const roles = permissionDoc?.roles || permissionDoc?.rolePermissions || {};
  const users = permissionDoc?.users || permissionDoc?.individualUsers || {};
  const userRecord = users?.[uid];
  const userPermissions = userRecord?.permissions || userRecord;
  const rolePermissions = roles?.[roleKey] || roles?.[roleKey[0]?.toUpperCase()+roleKey.slice(1)];

  // Explicit individual View settings take precedence, including false.
  const userView = readView(userPermissions?.[key]);
  if (userView !== undefined) return userView;

  // Role-level View settings are used when no individual override exists.
  const roleView = readView(rolePermissions?.[key]);
  if (roleView !== undefined) return roleView;

  // Preserve legacy teacher permissions while the school migrates settings.
  if (roleKey === 'teacher') return legacyTeacherPermissions?.[moduleName] === true || legacyTeacherPermissions?.[key] === true;

  // If no setting exists for this module yet, retain the safe read-only role template.
  // A saved explicit false is never overridden by this fallback.
  return (DEFAULT_VIEW[roleKey] || []).includes(key);
}
