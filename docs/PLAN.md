# Plan for the new Q-Manager

**Everything you keep on QDN in one place, and the files of your groups.** It should feel like a good file manager: quick, calm, nothing gets lost.

**Q-Drive and Q-Manager.** Q-Drive is your private drive: only you can open what is in it, until you share it with a person. Q-Manager shows what your names have put on QDN, public and private, and the files the members of your groups share with each other.

## 1. New code, in this repo

The old app is one file of 5,600 lines in which reading, publishing, folders and windows hang together, without a test. Most of its 49 faults ([OLD-FAULTS.md](OLD-FAULTS.md)) have three roots: an id made from the name, a list that is changed before QDN has answered, and one tree per kind that only knows what this device published. Repairing them means changing nearly every line, so new code is less work, and it can be tested. It stays in this repo with the history, because it is an update of the same app: same name on QDN, same old files.

TypeScript, React, MUI. The windows only know one door to the files (`src/source/source.ts`). Behind it stands QDN (`src/source/qdn`), or made-up files when the app is opened outside of Hub (`src/source/madeUp`).

## 2. Data on QDN

| What | Service, id | Content |
|---|---|---|
| A public file | by its kind: `IMAGE` (to 10 MB), `VIDEO`, `AUDIO`, `DOCUMENT`, else `FILE`; id `qmf_` + 26 random letters and digits | the file as it is, its real name as filename and title |
| A private file | `FILE_PRIVATE`, `qmf_…` | sealed; the filename says nothing |
| A file for a private group | `FILE`, `qmf_…` | sealed with the group's key |
| My list, one per name | `DOCUMENT_PRIVATE`, `qmf-list-v1` | sealed for one's own account: folders, and for each file name, kind, size, folder, date and how it is sealed |
| A group's list, one per member | `DOCUMENT`, `grp-<group>-files-v1` | the same for what this member put into the group; sealed in private groups |

- **Ids are random**, so a new file can never replace another (F1–F5), and they tell nobody the kind, the name or the group.
- **One list per name**: a name keeps its files when names are added, chosen or sold. Before a list is saved, the newest one is read again and both are joined entry by entry, so two devices don't undo each other. A list that couldn't be read is never replaced (F16), and what only the list on QDN knows stays, unless somebody removed it (F49).
- **A lost list can be made again.** Public files carry their name anyway, a private file carries it in its description, sealed with the file's own key.
- **Members' lists** are found with one search for all members. Files of somebody who left stay visible and say so.

**Sealing** uses two formats Hub already has, no third one:
- up to 50 MB the envelope with a key of its own (`ENCRYPT_DATA_WITH_SHARING_KEY`; `ENCRYPT_QORTAL_GROUP_DATA` for private groups). Links to such files open in Hub 3.0.3, 3.1 and GO today;
- above that `streamed-v1`: Hub seals while it sends, and plays films without loading them whole. Links to these don't open inside a chat yet, and the window says so. The list keeps a checksum, because this format doesn't notice changed data by itself.

The format of files in the new encrypted chats is good, but no Hub opens it from QDN, so links would open nowhere. The list says for each file how it is sealed, so it can be added later without touching old files.

## 3. On the device

IndexedDB `q-manager-2`: the last lists (the app opens at once, then looks for news), small pictures, changes not saved to QDN yet, and the running publish. The old app's stores are only read.

**The device is no safe place.** An app's storage belongs to one node address. In GO and up to Hub 3.0.3 all apps share it, so every key begins with `q-manager-2`; from Hub 3.1.0 on each app has its own, which starts empty. So the app always shows what is only on the device, with a button to save it.

## 4. Old files and folders

Coming from 0.2.7 is part of every stage; the tests are C1 to C18 in [OLD-FAULTS.md](OLD-FAULTS.md#coming-from-027). Tried with the published 0.2.7 in the Chromium of Hub 3.0.3 and of 3.1.0: under the same name and node address a new version finds everything the old one kept, and reads it without changing it.

- **Files** are found on QDN by their old ids and the exact name, without a button (F20): `pub-`, `pvt-`, `p-`, `grp-`, `gpub-` and `q-manager-858-…`. Pictures from Hub's chat had the same ids; they are told apart by their kind and their ending, and left out (F39).
- **Folders, names and pins** come from the old list on the device and from its backup on QDN (`q-manager-filesystem-v1`, older `qmgr-db-backup`). Both are joined: what only one of them knows stays, and for a file in both the newer list counts. An empty list removes nothing: 0.2.7 writes one whenever its storage is empty. The old trees for public and private become one, where each file shows a lock or a globe.
- **Most people have no backup:** none for 58 of the 76 names that published with Q-Manager since March 2026, when backups came (several names can belong to one person). So at the first start the app offers to save folders that are only on the device, with one tap for 0.01 QORT.
- **Hub 3.1.0 doesn't take along what apps kept in 3.0.3.** With a backup the folders come back, without one only the files do. The app then says so, and where the folders still are. Only Hub itself could bring them over.
- **Private files** can always be opened with one's own account, also when their name was only in a lost list: "Private file" with its date, and it can be named.
- **Nothing old is changed.** New names and folders for old files go into the new list, old links keep working.
- **An older Q-Manager** goes on showing its own list. It doesn't show new files, folders or names. What was deleted in the new one stays in its list and doesn't open.

## 5. Publishing, paying once, deleting

- Before anything is sent, every file gets its id and key, and both are written down on the device (F3). Then each has its own state: waiting, on its way, on QDN, failed, not sure.
- "Not sure" is looked up on the node, also among waiting transactions, before anything is sent again. "Go on" only sends what is missing.
- The cost stands in the window before the button: 0.01 QORT for each file and for the list.
- Photos lose place, time and camera unless that is switched off.
- Names, folders and moves are kept on the device at once and saved to QDN together, with one tap for 0.01 QORT.
- **Deleting** puts one byte in the place of the file, the only way QDN has, under the name that published it (F8). The window says what goes, what stays, that it can't be undone and what it costs. A file leaves the list when QDN has taken the deletion, not before (F7).
- Every failure gives one reason in plain words and a button to go on.

## 6. Fitting Hub

Hub's colours, changing with Hub at once. Three layouts by width: places at the side from 900 px, a compact one from 600 px, the phone's below that, down to 320 px. Opened with `?groupId=`, the app starts in that group. All texts are in one place from the start, for Hub's 12 languages. It works in Hub 3.0.3, 3.1 and GO: what only newer ones can do is asked for first and left out if missing.

## 7. Stages

1. The faults, this plan, a first version with made-up files. *(done)*
2. Reading everything: own, private, groups, old folders; opening every kind. *(done)*
3. Adding, folders, names, moving, saving the list.
4. Deleting, links, 12 languages, 10,000 files without waiting.
5. Only debugging, in Hub and GO, with old data; a review by somebody who didn't write it; the release.

## 8. Taken from Q-Drive

From its published version 1.1.0 (`main`, d503e35), adapted: Hub's colours and font (`src/hub-theme`), the frame's height (`src/hub/frame.ts`), menus, windows and messages (`src/components/common`, `src/state/toasts.ts`), status colours (`src/theme/tone.ts`), the views for PDF, pictures, sound and video (`src/viewers`), loading parts again after an update (`src/lib`), the script for the PDF files, and the rule for tap sizes (`e2e/targets.mjs`). Ideas only: the card for files on their way, dropping files, how a row is built, the picture check. Nothing from its unpublished work.

## 9. Open questions

1. **What belongs in My files?** Proposal: files of every kind. Videos and websites published with other apps get a view of their own, "From other apps". The many small notes apps write (comments, likes, settings) stay out.
2. **When is the list saved to QDN?** Proposal: together with the next file, or with one tap. Not after each change, because each time costs 0.01 QORT.
3. **Who can tidy up in a group?** Proposal: everybody deletes only their own files. Admins can hide a file of others in the group's list, in a later stage.
