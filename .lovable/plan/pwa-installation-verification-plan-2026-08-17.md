# PWA Installation Verification Plan

## Goals
Ensure the Progressive Web App (PWA) is correctly configured for installation on both mobile and desktop devices. This includes verifying the manifest file, icons, service worker scope, and the custom installation prompt.

## Technical Details

### 1. Web App Manifest
- **File**: `public/manifest.json` (created to replace missing `manifest.webmanifest`).
- **Configuration**:
    - `name` & `short_name`: "Bookary".
    - `display`: "standalone" for an app-like experience.
    - `start_url`: "/" to ensure the app opens at the root.
    - `scope`: "/" to cover the entire application.
    - `icons`: Verified 192x192, 512x512, and maskable 512x512 PNGs.

### 2. Service Worker (`public/sw.js`)
- **Scope**: Registered with `{ scope: "/" }` in `src/lib/register-sw.ts`.
- **Strategy**: 
    - **Cache First**: Static assets (JS, CSS, images).
    - **Network First**: HTML navigation (with IndexedDB fallback for offline).
- **Update**: Fixed the manifest reference from `.webmanifest` to `.json`.

### 3. Installation Prompt (`src/components/InstallPrompt.tsx`)
- **Desktop/Android**: Listens for the `beforeinstallprompt` event and shows a custom UI.
- **iOS**: Detects Safari and shows manual installation instructions (since iOS lacks the native event).
- **Visibility**: Included sitewide in `src/routes/__root.tsx`.

### 4. Head Metadata (`src/routes/__root.tsx`)
- Corrected the `<link rel="manifest">` path.
- Ensured PWA-specific tags (`apple-mobile-web-app-capable`, `theme-color`) are present.
