# Build a SHADOWS Android APK from a tablet

This project includes a lightweight Android WebView app shell. It opens your deployed SHADOWS website in a standalone Android app window. The actual game and multiplayer server remain hosted online; this APK is not an offline game and requires internet access.

## Before building

1. Deploy the existing Next.js SHADOWS project using `DEPLOY.md`.
2. Open the public `https://...` site in a browser and make sure it loads and you can enter the game.
3. Push the entire project, including the `android-app` folder and `.github/workflows/build-android-apk.yml`, to a GitHub repository.

## Build from GitHub on Android/tablet

1. Open your repository on GitHub.
2. Tap **Actions**.
3. Choose **Build SHADOWS Android APK** in the workflow list.
4. Tap **Run workflow**.
5. In the `game_url` field, enter the public HTTPS address of your deployed game, for example `https://your-game-host.example` (use your real address, not this example).
6. Tap **Run workflow** and wait for it to finish successfully.
7. Open the completed workflow run. Under **Artifacts**, download `SHADOWS-Android-debug-APK`.
8. Extract the downloaded artifact ZIP to get `app-debug.apk`.
9. Tap the APK on your Android device. If Android asks, allow your browser or file manager to install unknown apps, then continue installing.

## Important

- The APK is a debug-signed build intended for direct testing/sideloading. It is not a Play Store release.
- The app needs an internet connection and the deployed game site must remain available.
- Your Next.js APIs and live multiplayer rooms still run on the host configured in `DEPLOY.md`; this Android package does not create or host a server.
- If you change the website's URL, run the workflow again with the new URL.
- Keep the GitHub repository public or configure GitHub Actions access appropriately for your account. GitHub Actions usage/availability depends on GitHub's current plan and repository settings.
- The app is a simple WebView shell. For a future Play Store-ready release, add a proper app icon, splash screen, signing key management, privacy policy, and test the WebView/game controls on target Android versions.
