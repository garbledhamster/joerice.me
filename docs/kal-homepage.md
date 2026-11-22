# Install Kal on the Working Folder homepage

1. From the reviewed AI Helpers website ZIP, copy only `ai-helpers.js` to `assets/ai-helpers.js`.

   ```sh
   unzip -p "$KAL_WEBSITE_ZIP" ai-helpers.js > assets/ai-helpers.js
   shasum -a 256 assets/ai-helpers.js
   ```

   The verified bundle SHA-256 is `c733c619f1482518b93f5983a4bf9331bc25ad911eeaf6c03f95df6f905290b4`.

2. Put this tag after the application module in `index.html`. The package includes the original NULL Kal artwork and uses a compact black-and-red launcher on screens 340 CSS pixels wide or less.

   ```html
   <script id="aiHelpersScript" defer src="/assets/ai-helpers.js"></script>
   ```

3. Call `initFolderGuide` from `assets/js/folder/app.js` after the public Working Folder board and its navigation render. The adapter in `assets/js/folder/kal-guide.js` waits for the bundle and mounts on `.folder`. The stops are `build`, `work`, and `hire`. They point to the actual Build, Work & Notes, and Hire me links. Local answers use the public excerpts on those links. Native dialog routes, Login, and admin mode give the guide no access to the forms or editor content.

4. With Playwright, Chromium, and WebKit available, run the homepage and Working Folder checks.

   ```sh
   node tests/working-folder-browser-test.cjs
   npm run check:all
   git diff --check
   ```

   The browser harness uses test doubles for Firebase, CAPTCHA, and quote delivery. Use `WORKING_FOLDER_CAPTURES` to save viewport evidence. For a manual check, open Kal and choose Start review, then try the three stops. Close Kal and use Hire me or Login to verify native focus and Escape. Keep real submissions out of preview checks.

To disable the guide, remove the script tag from `index.html`. The Working Folder still initializes and its links retain their native routes.
