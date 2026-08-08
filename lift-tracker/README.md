# Lift Tracker — version 1

Lift Tracker is a private, mobile-first lifting log and deterministic progression guide. It uses plain HTML, CSS, and JavaScript, so there is nothing to compile and no paid service to configure. Once uploaded, the intended address is:

**https://jbcodysc.github.io/lift-tracker/**

The recommendation is deliberately labeled **Recommended next prescription**. It is a transparent program rule based on what you enter, not a claim that the result is scientifically or objectively optimal.

## The most important safety and privacy facts

- The app files are public because they are hosted in a public GitHub repository.
- Workout records are **not** inside those files. They are kept in IndexedDB, a browser-managed database on the phone or computer where you use the app.
- Lift Tracker has no analytics, account, backend, sync service, or code that uploads workout data.
- The phone’s data are not automatically copied to a desktop, to GitHub, or to a newly installed browser.
- Clearing Chrome/app site data, losing the phone, storage eviction, corruption, or changing to a different site address can remove or hide local records. Export JSON backups regularly and copy them somewhere other than the phone.
- Recommendations are advisory. Use judgment, appropriate safeties, and conservative loads—especially when lifting alone.

## Architecture in plain language

- `index.html` contains the page structure and phone controls.
- `styles.css` provides the responsive dark interface. Phone cards stack vertically; wider screens use columns.
- `program-config.js` is the central program definition: workout order, exercises, sets, rep ranges, increments, target RPE ranges, and optional exercises.
- `progression.js` is the recommendation engine. It is separate from the screen code and has no database or display responsibilities.
- `db.js` is the IndexedDB layer. It saves records/settings locally and validates lossless JSON restores.
- `app.js` connects the interface, database, progression engine, rotation, edit/delete flows, settings, exports, install prompt, and update banner.
- `manifest.webmanifest` describes the installable app. Relative `start_url` and `scope` keep it inside `lift-tracker/`.
- `service-worker.js` caches the app shell for offline use. Its scope is only the `lift-tracker/` directory.
- `icons/` contains the local install icons. No external fonts, scripts, APIs, or CDNs are used.

Because all runtime paths begin with `./`, the app works in a GitHub Pages subdirectory without hardcoding `/lift-tracker/`. The existing root homepage is not included in this package and is not overwritten by the app.

## Folder tree

```text
lift-tracker/
├── index.html
├── styles.css
├── app.js
├── db.js
├── progression.js
├── program-config.js
├── manifest.webmanifest
├── service-worker.js
├── README.md
├── TEST-REPORT.md
├── icons/
│   ├── icon-192.png
│   └── icon-512.png
└── tests/
    ├── progression.test.js
    └── run-tests.html
```

The `tests/` file is not needed at runtime, but keeping it with the source makes later changes safer.

## What version 1 does

- Shows the next item in the six-step Upper → Squat lower → Cardio → Upper → Deadlift lower → Cardio rotation.
- Lets you open any workout without changing the rotation.
- Seeds editable/removable starting records for bench (105 lb, 4×6, RPE 9) and squat (155 lb, 3×5, RPE 8).
- Shows the previous result, today’s target, compact entry form, recommended next prescription, explanation, and exercise history.
- Prefills weight/sets/reps, provides RPE 5–10 in 0.5 steps, and expands set-by-set reps only when needed.
- Saves, edits, and deletes records locally; subsequent recommendations are recalculated after an edit or deletion.
- Supports automatic recommendations plus a one-session manual target override.
- Lets you change sets, rep ranges, target RPE ranges, increments (including 2.5, 5, 10, or another positive value), optional calf raises, and exercise order. Stable exercise IDs keep histories intact when order changes.
- Logs the deadlift top set and its actual backoff weight/sets/reps separately, while calculating the next backoffs from the recommended top set.
- Logs simple cardio duration, Zone 2, optional five-minute sprint, and notes.
- Exports a lossless JSON backup and a readable CSV; restores JSON by merge or replace after validation.
- Installs as a standalone PWA when Chrome offers installation and works offline after its service worker has installed the app shell.
- Shows a user-controlled update banner rather than silently reloading an active workout.

## How the progression engine works

The engine reads the current result and up to the last three relevant entries. It uses `RIR ≈ 10 − RPE` as context but does not blindly convert one set into a one-repetition maximum.

### Compounds

- **Bench 4×6:** completed work generally adds 10 lb at RPE 5–6, 5 lb at RPE 6.5–8, and repeats around RPE 9. A stable/improving same-weight trend can permit a later 5 lb increase. A normal jump is capped at 10 lb.
- **Squat 3×5:** completed work uses larger but capped return-to-training jumps: about 15–20 lb at RPE 5–6, 10–15 lb at RPE 6.5–7, 10 lb at RPE 7.5–8, and 5 lb at RPE 8.5. RPE 9 normally repeats.
- **Deadlift top set 1×5:** adds 20/15/10/5 lb across the same broad RPE bands, normally repeating at RPE 9. Two backoff sets are calculated at about 90% of the next top set and rounded to 5 lb.
- A first missed compound prescription normally repeats. Repeated missed work or repeated RPE 9.5–10 produces a rounded reduction of about 6%, inside the requested 5–7.5% range.
- One unusually easy entry cannot exceed the exercise-specific jump cap.

### Light squat

Light squat is derived from the current heavy-squat working recommendation. It targets about 77.5%, is clamped to 75–80%, rounded to an available increment, and kept near RPE 6–7. It cannot aggressively turn itself into a second heavy day.

### Assistance exercises

Double progression keeps weight steady while set-by-set repetitions rise toward the configured top of the range. Repetitions are distributed evenly. When every set reaches the top at an acceptable RPE, the load rises by one configured increment and repetitions return to the bottom. High RPE, missed repetitions, and repeated failures make the result more conservative.

Every recommendation includes a plain-language reason. Example: “Repeat 105 lb because all 4×6 reps were completed, but the hardest set reached RPE 9.”

---

# Put Lift Tracker online without replacing your homepage

The instructions below were checked against official GitHub, Chrome, web.dev, and MDN documentation on **August 8, 2026**. Interface wording can change slightly; where GitHub or Chrome officially documents more than one label, both are noted.

## A. Back up the existing site first

Do this before adding anything.

### Easiest website backup

1. On a computer, open **https://github.com/jbcodysc/jbcodysc.github.io** and sign in to GitHub.
2. Near the upper-left file list, find the branch selector. It often says `main`. Select the branch that GitHub Pages uses; section B explains how to confirm it.
3. Click the green **Code** button.
4. Click **Download ZIP**.
5. Save that ZIP somewhere safe and do not edit it. This is a snapshot of the site files, but it does not contain Git history.

Official reference: [Downloading files from GitHub](https://docs.github.com/en/repositories/working-with-files/using-files/downloading-files-from-github).

### Better backup with GitHub Desktop

A **clone** is a complete local copy that also remembers the repository’s change history.

1. Install and open [GitHub Desktop](https://desktop.github.com/) and sign in.
2. Open the repository page in your browser.
3. Click **Code** → **Open with GitHub Desktop**.
4. In GitHub Desktop, choose a folder on your computer and click **Clone**.
5. Use **Current Branch** to select the Pages publishing branch.
6. Click **Fetch origin**. If **Pull origin** then appears, click it. “Pull” brings the newest GitHub changes into the computer copy.

Official references: [Cloning with GitHub Desktop](https://docs.github.com/en/desktop/adding-and-cloning-repositories/cloning-a-repository-from-github-to-github-desktop) and [syncing a branch](https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/syncing-your-branch-in-github-desktop).

Neither kind of repository backup contains workout data from your phone. Export that separately from Lift Tracker.

## B. Confirm the correct repository, branch, and source folder

`jbcodysc.github.io` is GitHub’s special repository name for the `jbcodysc` user site, but confirm the active settings rather than relying on the name alone.

1. Open **https://github.com/jbcodysc/jbcodysc.github.io**.
2. Click the repository’s **Settings** tab. If the tab is hidden, use the repository-tab overflow/dropdown.
3. In the left sidebar under **Code and automation**, click **Pages**.
4. Under **Build and deployment**, read **Source**.
5. If it says **Deploy from a branch**, write down both selected values:
   - the branch, commonly `main`; and
   - the folder, either `/(root)` or `/docs`.
6. If it says **GitHub Actions**, open the named workflow and identify which directory it publishes before uploading. A custom workflow can publish something other than the repository root.
7. Click **Visit site** on the Pages settings screen. Confirm that it opens your existing homepage.

For branch publishing, GitHub allows only `/(root)` or `/docs` as the source—not `/lift-tracker`. This is okay:

- If the source is `/(root)`, upload the app as `lift-tracker/` in the repository root.
- If the source is `/docs`, upload it as `docs/lift-tracker/`.

In either case, the public address is still `https://jbcodysc.github.io/lift-tracker/`.

Official references: [What is GitHub Pages?](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) and [configuring a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## C. Upload the application

First extract the delivered `lift-tracker.zip`. Upload the extracted **folder**, not the ZIP file.

### Method 1: GitHub website

1. Open the `jbcodysc.github.io` repository.
2. Use the branch selector to choose the exact Pages publishing branch from section B.
3. If Pages publishes from `/(root)`, stay at the repository root. If it publishes from `/docs`, open the `docs` folder.
4. Check that the existing root `index.html` is visible where expected. **Do not open, replace, rename, or delete it.**
5. Click **Add file** → **Upload files**.
6. Drag the complete extracted `lift-tracker` folder onto the upload page. GitHub’s official documentation supports dragging a folder.
7. Inspect the file list before saving. It must include:
   - `lift-tracker/index.html`
   - `lift-tracker/app.js`
   - `lift-tracker/service-worker.js`
   - and the other files from the folder tree above.
8. Make sure it does **not** say `lift-tracker/lift-tracker/index.html`. If it does, cancel and drag the inner folder instead.
9. Find the commit-message box. A **commit** is a named saved version of the repository. Enter: `Add lift tracker PWA`.
10. If GitHub offers a direct save, click **Commit changes**. GitHub’s documented branch workflow may instead say **Propose changes**; click it, create the pull request, and merge that pull request into the publishing branch. A change left only on an unmerged branch will not appear on a site published from `main`.
11. Return to the repository, select the publishing branch, and open `lift-tracker`. Confirm its `index.html` and all sibling files are present.

Official reference: [Adding a file to a repository](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository). GitHub currently limits browser uploads to 100 files at a time and 25 MiB per file; this package is well below both limits.

### Method 2: GitHub Desktop

1. Clone and update the repository using section A.
2. In GitHub Desktop, click **Current Branch** and select the Pages publishing branch.
3. Open that local repository in Windows File Explorer: in GitHub Desktop use **Repository** → **Show in Explorer**.
4. If Pages uses `/(root)`, copy the extracted `lift-tracker` folder directly into this repository folder. If Pages uses `/docs`, copy it into the local `docs` folder.
5. Do not replace the existing root `index.html`.
6. Return to GitHub Desktop and open the **Changes** tab. Confirm that only new files under `lift-tracker/` appear. If an unrelated root file appears as changed, stop and investigate before committing.
7. In **Summary (required)**, type `Add lift tracker PWA`. This is the commit message.
8. Click **Commit to BRANCH**, where `BRANCH` is the publishing branch name.
9. Click **Push origin**. “Push” sends the saved commit from the computer to GitHub.
10. Open the repository website, select the publishing branch, and confirm the complete folder is present.

Official reference: [Committing and pushing in GitHub Desktop](https://docs.github.com/en/desktop/making-changes-in-a-branch/committing-and-reviewing-changes-to-your-project-in-github-desktop?platform=windows).

## D. Wait for and verify deployment

1. In the repository, click **Actions**.
2. Open the newest Pages workflow run corresponding to your upload. It is often named **pages build and deployment**, although a custom workflow may have another name.
3. Wait for a green check mark. Open a red failed job to read its error.
4. You can also return to **Settings** → **Pages**; it links to the newest deployment and includes **Visit site**.
5. GitHub says publication can take up to 10 minutes.
6. Open **https://jbcodysc.github.io/lift-tracker/** exactly as written, including lowercase letters and the final slash.
7. Confirm that the old homepage still opens at **https://jbcodysc.github.io/**.

Official references: [Viewing workflow-run history](https://docs.github.com/en/actions/how-tos/monitor-workflows/view-workflow-run-history?tool=webui), [creating/viewing a Pages site](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site), and [Pages 404 troubleshooting](https://docs.github.com/en/pages/getting-started-with-github-pages/troubleshooting-404-errors-for-github-pages-sites).

If Lift Tracker initially shows 404, use the 404 checklist under Troubleshooting rather than editing your homepage.

## E. Install on an Android phone and test offline

1. Connect the phone to the internet.
2. Open **Chrome** on Android. Do not use an in-app browser embedded inside Gmail, Reddit, or another app.
3. Enter **https://jbcodysc.github.io/lift-tracker/**.
4. Wait for the entire interface to appear and for the connection pill to say **Ready offline**. The first visit must be online so the service worker can cache the app files.
5. If Lift Tracker shows an **Install app** button, tap it and follow Chrome’s prompt.
6. If that button is absent, tap Chrome’s three-dot **More** menu.
7. Tap **Add to home screen** → **Install**, then follow the prompt. Depending on Android/Chrome/device support, the wording may instead be **Install app**, **Install**, or **Add to Home Screen**.
8. If Chrome offers only **Create shortcut**, it may create a shortcut that opens in a normal browser tab rather than a fully installed PWA.
9. Open Lift Tracker from its new home-screen or app-launcher icon. With standalone mode working, it opens in an app-like window without Chrome’s address bar. Android’s status bar may remain.
10. While still online, close and reopen the app once. This gives the first-load service worker lifecycle time to finish.
11. Turn on Airplane mode and open Lift Tracker again. The interface and existing local data should load. Save a clearly labeled test record, close/reopen, confirm it remains, then edit or delete the test.

Official references: [Chrome Android: use web apps](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en), [web.dev PWA installation](https://web.dev/learn/pwa/installation), [service workers and first load](https://web.dev/learn/pwa/service-workers), and [MDN standalone display](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/display).

### Where phone data live

The log lives in browser-managed IndexedDB storage associated with the exact site origin `https://jbcodysc.github.io`. It is not part of the public repository. It is also not automatically available on your desktop, even when Chrome is signed into the same Google account.

To protect it on the phone:

1. Open Lift Tracker.
2. Tap **Settings**.
3. Open **Backup and restore**.
4. Tap **Export full JSON backup**.
5. Save or share the downloaded `.json` file to a safe location such as Google Drive, another computer, or another storage provider. The JSON is the lossless restore file.
6. Optionally use **Export readable CSV** for Excel or Google Sheets. It includes deadlift backoff columns. CSV is for reading and is not the full restore format.

## F. Update the application later without losing workout data

Application code and workout records are stored separately. Replacing files inside the repository’s `lift-tracker/` folder does not normally erase IndexedDB records. Still, export JSON before every update.

1. In the installed app, export a fresh JSON backup.
2. Back up or update the repository as in section A.
3. Replace only the application files inside the existing `lift-tracker/` directory. Keep its name and public URL unchanged.
4. Do not delete or move the existing root homepage.
5. In `service-worker.js`, change `CACHE_VERSION` to a new unique value, for example from `lift-tracker-v1.0.0` to `lift-tracker-v1.0.1`.
6. Confirm `APP_SHELL` still lists every required runtime file.
7. Commit and push/upload the changes.
8. Wait for the Pages deployment to finish successfully.
9. Open Lift Tracker online. When **A new app version is ready** appears, tap **Reload update**.
10. If the banner does not appear, fully close the installed app and every Chrome tab showing the site, reopen it online, and wait briefly. A normal refresh alone does not always activate a waiting service worker.

In plain language, the service worker is a small browser helper that keeps a named cache of the app files. The changed worker installs a new cache in the background while the old version continues serving any open workout. The banner lets you choose when the waiting version takes over. Old caches whose names begin with this app’s `lift-tracker-` prefix are removed after activation; the code does not delete unrelated caches for the homepage.

Changing or deleting Cache Storage does not itself delete IndexedDB workout records. **Clearing all site data can delete both**, so never use that as the first update step.

Official references: [web.dev PWA update lifecycle](https://web.dev/learn/pwa/update), [service-worker lifecycle](https://web.dev/articles/service-worker-lifecycle), and [MDN: using service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers).

## G. Troubleshooting

### 404 Not Found at `/lift-tracker/`

1. Wait up to 10 minutes after upload.
2. Open **Actions** and confirm the latest Pages job has a green check.
3. Confirm the URL is exactly `https://jbcodysc.github.io/lift-tracker/`.
4. Confirm the publishing branch and source folder in **Settings** → **Pages**.
5. In that source, confirm `lift-tracker/index.html` exists. The exact lowercase filename matters.
6. Make sure you extracted the ZIP and did not create `lift-tracker/lift-tracker/index.html`.
7. If Pages uses a custom Actions workflow, confirm that workflow copies `lift-tracker/` into its deployed artifact.
8. Check [GitHub Status](https://www.githubstatus.com/) for a Pages incident.

### Blank screen

1. Confirm JavaScript is enabled.
2. Use Chrome’s menu to reload while online.
3. Check that `app.js`, `db.js`, `progression.js`, and `program-config.js` sit beside `index.html` with exact lowercase names.
4. Re-upload any missing or zero-byte file.
5. If you can use desktop Chrome, press F12, open **Console**, reload, and look for the first red error. A “file did not load” message usually names the missing file.

### App loads but styling is missing

`styles.css` must sit beside `index.html`, and the HTML must retain `href="./styles.css"`. File names on GitHub Pages are case-sensitive. Re-upload the CSS file and deploy; then use the update banner or close/reopen online.

### Install option does not appear

- Confirm you are using Android Chrome at the HTTPS address, not a downloaded local file or embedded browser.
- Let the first load complete and reload/reopen once online.
- Confirm `manifest.webmanifest`, both icons, and `service-worker.js` return normally instead of 404.
- Chrome may already consider the app installed.
- Browser/device policy can prevent install. You can still use the site and choose **Add to Home screen** if offered.

### Offline mode does not work

- The first visit must be online.
- Wait for **Ready offline**, then close/reopen once before enabling Airplane mode.
- Check that every file named in `APP_SHELL` exists with matching capitalization.
- Service workers require HTTPS (GitHub Pages supplies it) or localhost; opening `index.html` directly from a file folder cannot enable offline mode.
- If an install failed partway through, reconnect, reload, and wait again.

### A new version does not appear

1. Confirm the newest Pages Actions run succeeded.
2. Confirm you changed `CACHE_VERSION` and deployed the updated `service-worker.js`.
3. Open the app online and use **Reload update** if shown.
4. Fully close every installed-app window and Chrome tab for the site, then reopen online.
5. Avoid clearing site data unless absolutely necessary. Export JSON first because clearing can erase the workout database.

### Workout data seem missing

- Confirm the URL has the same scheme and domain as before: `https://jbcodysc.github.io/lift-tracker/`.
- Check that you are using the same phone and same browser/profile. Data are not synchronized.
- An Incognito session has separate temporary storage.
- If site data were cleared or the app moved to another domain, restore the latest JSON backup under **Settings** → **Backup and restore**.
- Do not assume uninstalling/reinstalling will recover data. Export first whenever the app is still accessible.

Official background: [IndexedDB basics](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Basic_Terminology), [same-origin IndexedDB use](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB), and [storage eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

### JSON import fails

- Select a JSON file exported by Lift Tracker, not the CSV.
- Do not rename a different file to `.json`.
- If the file was hand-edited, restore the original. Validation rejects a wrong app ID/schema, malformed dates, unsafe object shapes, duplicate IDs in replace mode, and invalid JSON.
- Try another recent backup. A partially downloaded or truncated file cannot be restored.
- **Merge** preserves existing records and updates matching record IDs; **Replace** clears current Lift Tracker records/settings only after a second warning.

### Existing homepage was accidentally modified

Stop uploading. Use the backup from section A.

- On GitHub, open the changed root file, click **History**, open the last good version, and use GitHub’s controls to restore its contents in a new commit; or
- In GitHub Desktop, copy the good root files from your pre-change ZIP/clone back into the repository, review **Changes**, commit the restoration, and push.

Do not delete `lift-tracker/` unless you also intend to remove this app. Restoring the root homepage and keeping the subfolder are separate operations.

### GitHub Pages serves from another branch or folder

Return to **Settings** → **Pages**. Upload `lift-tracker/` into the exact publishing branch and its selected `/(root)` or `/docs` source. A folder present only on another branch is not deployed. For a GitHub Actions source, inspect the workflow’s artifact path instead of guessing.

### Manifest or service-worker subdirectory errors

The correct values are already in this package:

```json
"start_url": "./",
"scope": "./"
```

and registration uses:

```js
navigator.serviceWorker.register("./service-worker.js", { scope: "./" })
```

Keep `manifest.webmanifest` and `service-worker.js` directly inside `lift-tracker/`. Do not change their scope to `/`; that could make the app interfere with the existing homepage. Official references: [manifest `start_url`](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/start_url), [manifest `scope`](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/scope), and [service-worker registration scope](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register).

## Backup and restoration quick reference

### Full backup

**Settings** → **Backup and restore** → **Export full JSON backup**. Copy the downloaded file off the phone. The app records and displays the most recent export time locally.

### Readable spreadsheet copy

Use **Export readable CSV**. Open the CSV in Excel or import it into Google Sheets. It contains dates, exercises, top/normal weight, set-by-set reps, RPE, completion status, deadlift backoff details, next recommendation, manual-target flag, cardio fields, and notes. CSV is not the lossless restore format.

### Restore

1. Open **Settings** → **Backup and restore**.
2. Tap **Restore from JSON backup**.
3. Select the exported `.json` file.
4. Choose **Merge** to keep current records while adding/updating matching backup records.
5. Choose **Replace** only when the backup should become the entire local database. Confirm the second destructive warning.
6. Open **History** and inspect several exercises after restoration.

## Deterministic test harness

From a computer with Node.js, an advanced user can run:

```text
node tests/progression.test.js
```

No npm installation is required. The delivered version passed all 18 progression-engine checks, including the required examples. Full browser, storage, offline, and acceptance results are in `TEST-REPORT.md` and summarized in the delivery message accompanying the ZIP.

## Sensible future improvements (not version 1)

- A simple per-exercise strength/volume chart.
- Session templates for warm-up sets.
- An optional training-timer notification.
- A more detailed cardio history view.
- Optional encrypted user-controlled synchronization, only after a clear privacy and recovery design.
- Automated browser regression tests for every edit/import/update screen.

Version 1 intentionally excludes accounts, social features, public profiles, advertisements, subscriptions, analytics, cloud sync, and a backend.
