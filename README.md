# CDS COMMAND — IMA Preparation Platform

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

## Firebase cloud setup
The app runs in local-browser mode until Firebase is configured.

1. Create a Firebase project at https://console.firebase.google.com/
2. Add a Web App and copy its configuration.
3. In Authentication → Sign-in method, enable **Anonymous**.
4. Create a Firestore database.
5. Create Firebase Storage.
6. Copy `.env.example` to `.env` and fill in all `VITE_FIREBASE_*` values.
7. Restart the Vite dev server.

### Suggested Firestore rules
The app stores each anonymous user's workspace at `users/{uid}/workspace/main`. A starting rule set is:
```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/workspace/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```
### Suggested Storage rules
```text
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/papers/{fileName} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```
Review security rules and Firebase quotas before using real personal data. Anonymous authentication is device/session-oriented; for reliable cross-device access, upgrade to email/password or Google sign-in and account linking.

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
