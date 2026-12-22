# CDS Buddy — IMA Preparation Platform

A personal, responsive CDS IMA preparation dashboard with syllabus tracking, PYQ question-bank authoring, timed exams, answer-key grading, result history and backup/restore.

## Requirements
- Node.js 20 or newer
- npm
- Optional Firebase project for cloud sync and file uploads

## Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite.

## Production build
```bash
npm run build
npm run preview
```

## Firebase cloud setup (multi-user, up to 5 accounts + real-time sync)
The app uses Firebase Authentication (**Email/Password**), **Cloud Firestore** (real-time cross-device sync + offline IndexedDB cache), and **Firebase Storage** (per-user PDF uploads up to 25 MB).

1. Create a Firebase project at https://console.firebase.google.com/
2. Add a Web App and copy its configuration into `.env` (using the `VITE_FIREBASE_*` keys from `.env.example`).
3. In **Authentication → Sign-in method**, enable **Email/Password** and **Google** (disable Anonymous sign-in).
4. In **Authentication → Settings → Authorized domains**, add your deployed domain (e.g. `cds-buddy-green.vercel.app`).
5. Create a **Firestore Database** and publish the rules from [`firestore.rules`](./firestore.rules) (enforces private per-user isolation and an atomic **5-user seat cap** in `appMeta/registry`).
6. Create **Firebase Storage** and publish the rules from [`storage.rules`](./storage.rules) (requires the same 5-user membership check via cross-service Firestore rules and a 25 MB upload limit; if you use a non-default Firestore database ID, replace `(default)` in `storage.rules`).
7. Restart `npm run dev` (and set the same 6 `VITE_FIREBASE_*` variables in Vercel Project Settings, then redeploy).

> **Multi-user limit note**: On the free Spark plan (no server-side Cloud Functions), Firestore and Storage rules strictly block any 6th user from reading or writing data, and the client atomically claims seats via `runTransaction` (cleaning up any rejected 6th Auth signup). To block Auth account creation *before* signup hits Firestore, upgrade to Firebase Identity Platform / Blaze with a `beforeUserCreated` Blocking Function.

## Multi-platform & device sync
- Sign in with the same email and password on **phone, tablet, or desktop** to see live synced updates via Firestore `onSnapshot` + persistent multi-tab offline caching.
- Each user's local cache is isolated per UID (`cds-buddy:<uid>`).
- **Install as an app (PWA)**: The app ships with `public/manifest.webmanifest` and app icons, so you can use **Add to Home Screen** (Android/iOS) or **Install App** (Chrome/Edge desktop).

## PYQ workflow
- In **PYQ Library**, create a paper and select the subject/year.
- Add structured questions with four options and the correct answer.
- Or import a plain-text answer key using lines such as `1,A`, `2,C`, `3,B`.
- Go to **Exam Centre**, choose subject/paper and duration, then start.
- The app scores correct, incorrect and unanswered questions using CDS subject marking rules.

### Important source-document limitation
Uploading a PDF currently saves the source file to Firebase Storage when configured (or records its metadata locally). It does **not** automatically extract the PDF into verified questions. Add questions manually in the question bank. This avoids silently grading OCR mistakes or mismatching booklet-series question numbers. PDF.js is included as a dependency for a future verified import workflow.

## Scoring
- English and GK: +100/120 for correct, −100/360 for incorrect.
- Mathematics: +1 for correct, −1/3 for incorrect.
- Unanswered: 0.
- Score is computed from the stored answer key associated with each structured question.

## Preparation percentage
The dashboard counts each syllabus subtopic as one unit. Overall completion is completed subtopics divided by all listed subtopics. Subject completion is calculated the same way. This is a study-progress indicator, not a measure of exam mastery.

## Data and privacy
- Browser local storage is used as an offline/local fallback.
- Firebase Firestore sync is enabled only when all config variables are present.
- Use Settings → Export backup to download your workspace JSON.
- Keep backup files private. Do not share Firebase service credentials.
- This is a personal study tool, not an official UPSC application.

## Deployment
Deploy the project to Vercel as a Vite app. Set the `VITE_FIREBASE_*` environment variables in Vercel project settings if cloud sync is required, then redeploy.
