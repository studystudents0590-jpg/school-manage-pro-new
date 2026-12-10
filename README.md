# School Manager Pro

Complete project package.

## Teacher direct-login student access fix
- `src/App.jsx`: waits for the school permission document, resolves teacher-specific permissions, and queries only permitted classes.
- `firestore.rules`: uses the same UID-first / teacher-profile-ID fallback for individual teacher permissions.
- `firebase.json`: deploys the included `firestore.rules` file.

## Deploy
1. Review and commit the complete project to GitHub.
2. Deploy the frontend through the existing Vercel GitHub connection.
3. From the project root, deploy Firestore rules with `firebase deploy --only firestore:rules`.
4. Test direct teacher login, browser refresh, logout/login, and confirm only permitted classes are visible.

Do not replace production rules until they have been reviewed against the live Firebase project and tested in the Firebase Emulator / Rules Playground.

## Teacher / Roles & Permissions access fix

This update adjusts Firestore user-profile reads so a School Admin can list and read user documents only when their `schoolId` matches the School Admin's own `schoolId`. Super Admin retains the existing cross-school access, while teachers and other users remain restricted to their own user profile. The teacher workspace also now shows a clear permissions-load error instead of silently presenting an empty student list when the `schoolPermissions` listener fails.

After deploying the frontend, deploy the updated rules from the project root:

```bash
firebase deploy --only firestore:rules
```

Then test with a School Admin account (Roles & Permissions should list only users from that school), and with a direct Teacher login (assigned class students should load without first logging in as School Admin). Also verify that a School Admin cannot read users from another school's `schoolId` and that a Teacher cannot list other users.
