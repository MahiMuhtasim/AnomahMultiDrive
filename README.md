# Anomah Multi Drive

**Build by Mahi Muhtasim**

A minimal, multi-account Google Drive video and audio hub with a built-in media player, category organization, and installable PWA support.

## Features
- **Sign in with Google** and link multiple Google Drive accounts in one place (`drive.readonly`).
- **Unified Media Library** organized by Media Type, Google Drive folders, and custom user categories.
- **Built-in Video & Audio Player** with playback speed, Picture-in-Picture, resume progress, favorites, and floating audio mini-player.
- **PWA Support** — install directly on Android, iOS, or Desktop.

## Development & Web Build
```bash
npm install
npm run lint
npm run build
```

## Android APK Build (via GitHub Actions)
1. Push this repository to GitHub (`main` or `master` branch).
2. Open the **Actions** tab in GitHub — the `Build Android APK` workflow compiles the TypeScript/Vite bundle, wraps it with Capacitor Android, and outputs `Anomah-Multi-Drive-debug-apk`.
3. Note: When running as a native Android APK, add your Android package ID (`com.mahimuhtasim.anomahmultidrive`) and signing SHA-1 in your Google Cloud / Firebase Console OAuth configuration.
