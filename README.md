# DINKA Milk & Dairy

## Architecture

DINKA is a static HTML, CSS, and JavaScript frontend. Firebase Authentication handles email/password and Google sign-in. Business records are stored in browser IndexedDB, separately for each signed-in user and browser. There is no application backend or cloud database.

## Run locally

Serve the project root using VS Code Live Server or another static HTTP server. The site does not require a Node server or build step. Firebase Authentication requires the local hostname to be authorized in Firebase Authentication settings.

Run the source checks with:

```powershell
npm.cmd install
npm.cmd run check
```

## Deploy to Vercel

The project root contains `index.html` and all required frontend assets. Vercel serves these files directly; no build command or output directory is required. `vercel.json` only applies security headers, and `.vercelignore` excludes local data, environment files, tests, and development files.

Import the GitHub repository using its root directory and the **Other** framework preset. Leave Build Command and Output Directory unset. Connect the production branch for automatic deployments.

## Firebase Authentication

The existing Firebase Web config is in `firebase-config.js`. The UI supports email/password sign-up and login, Google sign-in, password reset, and logout; phone OTP is not used. Configure Email/Password and Google under Firebase Authentication → Sign-in method, and authorize the hostnames used for local and production access. Do not add Admin SDK credentials or private keys to frontend files.

## Business data

Dairy records remain in browser IndexedDB. They are not synchronized between devices and can be lost if browser storage is cleared. Use the app's backup download to keep a copy.
