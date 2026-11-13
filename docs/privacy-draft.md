# Tartanism privacy text — prepared for publication

Draft for the app's public privacy page; not yet published. Based on the source
prepared for build 8 on November 12, 2026. Confirm this text and the App Store
privacy answers against the final submitted binary.

## Proposed public text

Tartanism creates tartan patterns on your device. You do not need an account.
The app does not send your patterns, names, collection, or usage history to
Edgeless Lab. It contains no advertising or analytics service.

Your saved patterns, names, recent pattern session, and daily progress are stored
locally on your device. Removing a pattern from your collection deletes its saved
collection entry. Uninstalling the app removes its local app storage; copies
already exported to Photos or shared elsewhere remain in those destinations.

When you choose to export a card or video, Tartanism asks for permission to add
the generated file to Photos. It does not request access to read your photo
library. You can control this permission in iOS Settings.

Sharing is initiated by you through the iOS share sheet. The app or destination
you choose receives the exported file and handles it under its own privacy
policy. Temporary export files may remain in the app's temporary storage until
iOS removes them.

For questions about Tartanism, visit https://edgelesslab.com/support/.

## Source check

- `app/src/store/persistence.js`: local IndexedDB collection and session storage.
- `app/src/store/kv.js`: local daily progress storage.
- `app/src/native/media.js`: user-triggered Photos save and system sharing.
- `ios/App/App/SaveToPhotosPlugin.swift`: Photos add-only permission.
- Shipping entry point is `app/`; the separate root React studio and its optional
  Supabase integration are not bundled into the iOS app.

The draft describes app behavior only. Apple diagnostics, device backups, linked
websites, and third-party share destinations are governed by their respective
services. No App Store privacy form or public website was changed in this work.
