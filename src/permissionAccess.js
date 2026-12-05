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

export function canAccessModule({ role, moduleName, permissionDoc, uid, legacyTeacherPermissions }) {
  if (!role || role === 'superadmin' || role === 'schooladmin') return true;
  if (!permissionDoc || permissionDoc.__loadError === true) return false;
  const key = permissionModuleName(moduleName);
  const userPermissions = permissionDoc?.users?.[uid]?.permissions;
  const rolePermissions = permissionDoc?.roles?.[role];
  const userEntry = userPermissions?.[key];
  const roleEntry = rolePermissions?.[key];

  // A user-level setting wins even when it is explicitly false.
  if (userEntry && Object.prototype.hasOwnProperty.call(userEntry, 'View')) return userEntry.View === true;
  if (roleEntry && Object.prototype.hasOwnProperty.call(roleEntry, 'View')) return roleEntry.View === true;

  // Preserve the app's existing teacher permissions while settings are migrated.
  if (role === 'teacher') return legacyTeacherPermissions?.[moduleName] === true || legacyTeacherPermissions?.[key] === true;
  // Keep the established Parent/Student read-only defaults until an admin saves a specific setting.
  return (DEFAULT_VIEW[role] || []).includes(key);
}
