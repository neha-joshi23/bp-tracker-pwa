# Amar BP Tracker — zero-cost PWA source

## What this is
A small, responsive installable iPhone Home Screen web app. It is not a native App Store app. It can be developed on Windows and installed through Safari on both iPhones.

## Included
- Simple sign-in/create account
- BP entry with automatic server timestamp
- Latest reading and history
- Basic recent-reading chart
- CSV export and print/save-to-PDF
- Amar-owned profile with read-only trusted viewer access
- Firestore security rules
- PWA manifest, service worker and icons

## Important Firebase clarification
Because this is a PWA, register a **Firebase Web App** in your Firebase project. You do not register an iOS app. A Firebase Web App registration is the correct client configuration for a browser-based PWA, even when the app is installed on iPhones.

## Setup
1. Go to https://console.firebase.google.com and create a project. Keep it on the no-cost Spark plan; do not enable billing.
2. In Project settings > General > Your apps, click Add app and choose the **Web** icon. Register `Amar BP Tracker`.
3. Copy the config values into `firebase-config.js`.
4. In Authentication > Sign-in method, enable Email/Password.
5. Create a Firestore database in production mode.
6. Paste all of `firestore.rules` into Firestore Rules and Publish.
7. Create a private GitHub repository named `amar-bp-tracker` and upload all files in this folder to its root.
8. In GitHub repository Settings > Pages, select Deploy from branch, `main`, `/ (root)`.
9. Add `YOUR-USERNAME.github.io` to Firebase Authentication > Settings > Authorized domains.
10. Open the published URL in Safari on both iPhones. Tap Share > Add to Home Screen.

## Sharing
1. Amar creates his account on his phone.
2. You create your own account on your phone.
3. You sign in and copy your account UID from the app.
4. Send the UID privately to Amar.
5. Amar pastes it into Share with a trusted person and grants access.
6. Your account should then show Amar's readings as read-only. Sign out and back in if needed.

## Testing before real data
Use fictional readings and two test accounts first. Confirm the viewer sees updates, cannot add readings, and an unshared third account cannot access the records. Test CSV/PDF export and sign-out. Do not use real health data until these checks pass.

## Limitations and safety
- No software can be guaranteed bug-free. This package requires configuration and real-device testing.
- iOS may suspend PWAs; dependable daily reminders should be set in Apple Reminders or Clock. Background web notifications are not guaranteed.
- Free GitHub Pages is public hosting. The app source and Firebase config are not private secrets; health readings remain in Firestore and are protected by rules. Do not put real readings in repository files.
- Firebase Spark quotas and terms can change. This app does not require billing; keep the project on Spark and review usage.
- The app is a record-keeping aid, not a diagnosis. For BP above 180 systolic and/or 120 diastolic, wait one minute and recheck. If it remains high, seek urgent medical guidance. If accompanied by chest pain, breathlessness, weakness, vision changes or difficulty speaking, call emergency services.

## Reminder setup
On each iPhone, open Reminders, create `Update BP`, set a daily repeating time agreed with Amar, and enable notifications. This is the most dependable no-cost option for this PWA.
