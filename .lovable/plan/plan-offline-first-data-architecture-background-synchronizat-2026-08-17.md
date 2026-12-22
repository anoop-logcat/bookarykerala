# Plan: Offline-First Data Architecture & Background Synchronization

Upgrade Bookary to a true offline-first application by implementing a persistent local database layer and a robust background synchronization strategy.

## User-facing changes
- **Offline Reliability**: Browse previously loaded books, view your profile, and check rental status even without internet.
- **Background Sync**: Actions taken offline (like adding a book to Loved or requesting a return) will automatically synchronize when connectivity is restored.
- **Consistent Performance**: The app will feel faster as data is primarily served from the local database, with network updates happening in the background.

## Technical details
- **Persistent Storage**:
    - Standardize on **IndexedDB** for all data storage (currently partially split between localStorage and IDB).
    - Expand the React Query persister to cover all essential data paths (Favorites, Rentals, Diary, Profile).
- **Background Synchronization**:
    - Implement a **Sync Queue** in IndexedDB to store mutations (writes) performed while offline.
    - Add a `useSyncManager` hook to the root route that monitors connectivity (`online`/`offline` events) and flushes the sync queue when back online.
    - Leverage Capacitor's `Network` API for mobile-specific connectivity monitoring.
- **Data Integrity**:
    - Use "Optimistic Updates" across all mutations to ensure the UI updates instantly.
    - Implement conflict resolution logic for sync (e.g., "last write wins" or merging specific fields).
- **Optimized Data Fetching**:
    - Refactor `withOfflineCache` in `src/lib/books.ts` to use IndexedDB instead of localStorage to avoid quota limits.
    - Ensure background refreshes don't trigger intrusive loading states (using `placeholderData` and background fetching).
