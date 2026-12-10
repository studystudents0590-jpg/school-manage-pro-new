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
