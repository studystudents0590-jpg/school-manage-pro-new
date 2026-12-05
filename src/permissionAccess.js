// Shared permission resolver for the existing Role & Permissions settings.
// Individual-user values override role defaults, including explicit false values.
const MODULE_ALIASES = {
  'Admission': 'Students',
  'Examinations': 'Results & Report Cards',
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

const normalized = value => String(value || '').trim().toLowerCase();
function findKey(object, wanted) {
  if (!object || typeof object !== 'object') return undefined;
  if (Object.prototype.hasOwnProperty.call(object, wanted)) return wanted;
  const target = normalized(wanted);
  return Object.keys(object).find(key => normalized(key) === target);
}
function readAction(entry, action) {
  const key = findKey(entry, action);
  return key === undefined ? { found: false, value: undefined } : { found: true, value: entry[key] };
}

export function permissionModuleName(name) {
  const alias = MODULE_ALIASES[name];
  if (alias) return alias;
  const target = normalized(name);
  const aliasKey = Object.keys(MODULE_ALIASES).find(key => normalized(key) === target);
  return aliasKey ? MODULE_ALIASES[aliasKey] : name;
}

export function canAccessModule({ role, moduleName, permissionDoc, uid, legacyTeacherPermissions }) {
  const normalizedRole = normalized(role);
  if (!normalizedRole || normalizedRole === 'superadmin' || normalizedRole === 'schooladmin') return true;
  if (!permissionDoc || permissionDoc.__loadError === true) return false;

  const key = permissionModuleName(moduleName);
  const rolesKey = findKey(permissionDoc.roles, normalizedRole);
  const usersKey = uid ? findKey(permissionDoc.users, uid) : undefined;
  const rolePermissions = rolesKey ? permissionDoc.roles[rolesKey] : undefined;
  const userRecord = usersKey ? permissionDoc.users[usersKey] : undefined;
  const userPermissions = userRecord?.permissions;
  const userModuleKey = findKey(userPermissions, key);
  const roleModuleKey = findKey(rolePermissions, key);
  const userEntry = userModuleKey ? userPermissions[userModuleKey] : undefined;
  const roleEntry = roleModuleKey ? rolePermissions[roleModuleKey] : undefined;

  // An explicit individual setting always wins, even when it is false.
  const individualView = readAction(userEntry, 'View');
  if (individualView.found) return individualView.value === true;

  const roleView = readAction(roleEntry, 'View');
  if (roleView.found) return roleView.value === true;

  // Preserve legacy teacher module permissions while school settings migrate.
  if (normalizedRole === 'teacher') {
    return legacyTeacherPermissions?.[moduleName] === true || legacyTeacherPermissions?.[key] === true;
  }

  // Defaults apply only when neither role nor individual settings explicitly set View.
  return (DEFAULT_VIEW[normalizedRole] || []).some(item => normalized(item) === normalized(key));
}
