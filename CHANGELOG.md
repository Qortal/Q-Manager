# Changelog

All notable changes to this project will be documented in this file.

## [1.0.3] - 2026-12-30

### Changed

- **Smaller tiles where it is narrow**: four files in a row in a side panel or a small window, three on a phone. Before, there were two, each larger than in a wide window. When the window gets wider they grow a little, until there is room for one more. A small tile has the name in one line, and below it who else the file is from, or its day. Wide windows are as before.

## [1.0.2] - 2026-12-30

### Added

- **The app says which version it is**, at the bottom of the panel on the left. On phones and in small windows it stands below the other places, which open with a tap on the title. A tap on the version says what is new in it, and what the versions before brought, in all 12 languages.

### Fixed

- Two builds of the same source are the same now. Before, the app's picture went into the code or lay beside it, as it happened.

## [1.0.1] - 2026-12-30

### Added

- **Your files show as a grid with small pictures of what is in them**: photos, the first page of a PDF, a moment of a film, also of private files and those of a group. They are made on your device when a file comes into view, and stay there, sealed. Text, sound, archives and very large files keep their icon. One tap next to the search changes to the list and back, and the app remembers it.
- **Large private files can be replaced with a newer version, too** (above 50 MB, 16 MB on a phone). The newer version goes out as a new file with a key of its own, under the same name and in the same folder. The old one is deleted after it, once the node says that the new one is there. Hub or GO asks twice, and it costs 0.01 QORT more. The window says so before.
- The app's own picture stands next to its name, and in the middle while it loads.
- A link to a file also says how large it is, how long a film or a sound plays, and the measures of pictures and films, as far as the app knows them. A card in a chat can show that before the file is loaded.

### Fixed

- A large file of a private group that was replaced right after it was added couldn't be opened by anybody afterwards. Such a file never gets a second content in the same place now.
- The details of a large private file said that people with a link could open it, and the window for adding said that one can still give somebody a link. There is no link to such a file, and both say so now.
- After copying the link of a group's file, the message didn't say that it opens only in the chat of that group, and was gone after four seconds. In another chat "Save to disk" does nothing. It says so now, and stays longer.

## [1.0.0] - 2026-12-30

A new app in the place of the old one, under the same name. It finds the files, folders and links of 0.2 by itself and changes nothing of them. [docs/PLAN.md](docs/PLAN.md) says how it works, [docs/OLD-FAULTS.md](docs/OLD-FAULTS.md) what was wrong before.

### Added

- **All files of all your names in one list**, private and public together. They are found on QDN without a button and without an import.
- **Many files at once:** one window says where they go, who can open them, under which name, and what it costs.
- **Each file shows how far it is.** What didn't get through can be sent with one tap, also when the app was closed in the middle. The app looks on QDN first, so what arrived isn't sent again.
- **Photos lose their place, time and camera** before they go out, unless you switch that off. Files where that can't be done are named.
- **A newer version** in the place of a file, under the same link.
- **Viewers** for pictures, PDFs, films, sound, text and Markdown.
- **Folders, names and pins in one sealed list** for all your names. Two devices don't undo each other: lists are joined line by line.
- **Groups:** the files of all members and who they are from, folders, and a start in the group when the app is opened from its chat.
- **From other apps:** films, websites and more that other apps published under your names.
- **Large private files**, up to 2 GB, sealed piece by piece while they are sent.
- **12 languages**, the one Hub is set to. Arabic runs from right to left.
- **Phones, Hub's small window and wide screens**, light and dark as in Hub, with keyboard and screen reader. GO's Back button closes windows and folders.
- **A quick start:** what was there last shows before the node has answered, and 10,000 files don't slow it down.

### Changed

- Every file gets a random id that is used once. Before, the id was made from the first 20 letters of the name, so a file could replace another one.
- The name of a sealed file lies sealed beside it. It isn't lost with the list any more, and in a private group only the members can read it.
- Private and public files share the same folders. A lock or a globe shows which is which.
- What the app keeps on the device is sealed for the account.
- A deleted file leaves the list when QDN has taken the deletion, not before. The window says what goes, what stays and what it costs.

### Removed

- The list of folders as a file, to save it and to read it back. The list on QDN takes its place.
- The switches for small pictures and for reminders. Small pictures show by themselves, and what is only on this device stands in a bar until it is saved.

### Fixed

- The 49 faults in [docs/OLD-FAULTS.md](docs/OLD-FAULTS.md). The worst lost files, folders or money without a word: files that replaced each other, files that were paid for and not in the list, a deletion under the wrong name, and an empty list in the place of a good one.

## [0.2.1 to 0.2.7]

### Added

- QDN filesystem backups now include both the filesystem snapshot and the private resource index so another node can restore the same local state.
- Startup now compares the local filesystem state against the published QDN backup and prompts to load the QDN version when they differ.
- Out-of-date QDN publish state now appears as a small notification badge instead of opening the publish diff immediately.
- Manual publish/import actions now clear stale publish notifications and keep the sync baseline aligned with the current filesystem state.

### Changed

- The `Sync filesystem backup` toggle now controls publish reminders, not startup restore checks.
- Auto-sync no longer interrupts the user as soon as a mismatch is detected; the diff is now opened from the notification badge.
- Private file display labels are kept separate from filesystem identity so private entries do not turn into phantom tree items.
- Filesystem size summaries continue to report the summed sizes of represented files, which can look large even though the QDN backup payload is metadata-only.
- Group mode now prefers the embedded/current group hint when Q-Manager loads inside Q-Chat, and the group picker shows per-group file counts sorted by the most-populated group first.

### Fixed

- Deleted private files no longer reappear in sync prompts because publish baselines are normalized from the current filesystem tree plus private index.
- Restore and publish diffs now compare the filesystem snapshot and private resource index together, which keeps backup decisions accurate.
- Startup restore prompting now works consistently even when auto-sync is disabled.
- Large private media previews remain separate from the backup snapshot flow, so preview cost is not the same thing as backup publish size.
- Successful private previews now refresh the cached thumbnail in the private index, so a better preview can replace a stale image thumbnail.
- Group publish actions now normalize group IDs before encryption and publish, which avoids string/number mismatches when selecting a group.
- Public group publishes now stay unencrypted, while private groups use `ENCRYPT_QORTAL_GROUP_DATA` and write matching entries into the private resource index.
- Public group files are no longer treated like private resources just because they belong to a group, so previews, thumbnails, and deletes follow the correct path.
- Group embed links and published identifiers now follow the Q-Chat-compatible `grp-q-manager_0_group_...` / `grp-q-manager_1_group_...` convention, which keeps private group embeds decryptable and public group files unencrypted.
- Group embed links now also carry the selected `groupId` as a compatibility hint, since the current Q-Chat image embed path decrypts against the active group context.
- Delete-from-QDN now batches multiple selected files through the multi-publish request instead of republishing tombstones one at a time.
- Discovery/import now prefers the group ID encoded in the identifier when reconstructing previously published group files, so they land in the correct group bucket instead of the first selected group.
- Private embed creation now prefers the file node's stored sharing key before querying resource properties, which keeps freshly published private image embeds consistent with the key used to encrypt them.
- Private and private-group publishes now encrypt the raw file bytes once and publish them as externally encrypted data, while file metadata continues to live in the private resource index.
- Right-click file menus now include a `copy embed link` action that uses the file's default name and the same embed-link logic as the file details dialog.
- The app shell now keeps its dark background filled in embedded Q-Chat layouts so the lower page area does not flash white while scrolling.
- Multi-file publish now updates the live filesystem tree incrementally, so all files in a batch stay visible after group/private publishes.
- The bulk-move modal now tolerates the group-map fallback state and always renders the active group's folder tree instead of assuming the tree is already an array.

### Notes

- The QDN backup is still an encrypted metadata snapshot, not the raw contents of every file in the filesystem.
- Legacy QDN backups remain readable.

## [0.2.0] - 2026-02-28

### Added

- Filesystem persistence now supports IndexedDB with localStorage backup/fallback behavior.
- Versioned/timestamped storage records for safer persistence reconciliation.
- QDN filesystem structure sync actions.
- Option to publish filesystem structure to QDN.
- Option to import filesystem structure from QDN.
- Option to discover previously published Q-Manager resources and import them into the UI.
- Automatic import destination folder: `Recovered Imports`.
- Multi-select file workflow with per-item checkboxes in the grid.
- Bulk selected-file action mode in bottom controls: `Move`, `Remove`, `Delete from QDN`.
- Bulk move modal for selected files with target folder selection.
- QDN tombstone delete flow by republishing each selected file identifier with `data64` for `"d"`.
- File preview support from the main grid.
- Right-click context menu action: `preview`.
- Double-click file behavior to open preview.
- Optional `Show thumbnails` checkbox above the main action controls.
- Image thumbnails in file tiles when thumbnail mode is enabled.
- File `displayName` support for UI labels (separate from published `name` / `identifier`).
- Right-click context menu action: `More info` modal with full known file metadata dump.
- Optional live metadata fetch from QDN resource properties (`GET_QDN_RESOURCE_PROPERTIES`) from the `More info` modal.
- Automatic metadata hydration back into file nodes from fetched properties (size, mime, display filename when appropriate).
- Selected-files footer now shows aggregated file size with unknown-count fallback.
- Per-file size display in selected file details dialog.
- File pinning support (`pin file` / `unpin file`) persisted in filesystem data.
- Visual pin badge on pinned file tiles.
- Extension-based preview inference and text preview mode (`.txt`, `.md`, `.json`, etc.).

### Changed

- IndexedDB is treated as the primary storage source, with localStorage retained as backup.
- Storage load flow now heals missing/failed IndexedDB state from localStorage fallback data when needed.
- Storage save flow now writes through a combined helper to reduce drift between stores.
- Folder/file tile visuals were refreshed for stronger readability and hierarchy.
- File rename behavior now updates `displayName` for files (folder rename behavior remains structural).
- Selection is cleared when switching top-level mode tabs (`public` / `private` / `groups`) or selected group.
- Missing/discovered file imports now attempt property hydration and use resolved filename for display labels.
- `remove directory` context action now uses a delete icon (pin icon reserved for pinning behavior).

### Fixed

- `utils.ts` TypeScript typing issues and Promise/file handling edge cases.
- Publish service default selection precedence bug in single publish flow.
- Publish service dropdown menu rendering/opacity issues in modal context.
- Better error fallback behavior for preview/thumbnails when media cannot be loaded.
- Custom button component now honors the `disabled` prop.
- Discovery/import now ignores tombstoned QDN resources by filtering very small (delete marker) resource sizes.
- Preview fallback now handles text-like resources better when MIME metadata is missing by deriving from filename extension.

### Notes

- QDN publish/import works with the in-memory filesystem state, not direct storage backend snapshots.
