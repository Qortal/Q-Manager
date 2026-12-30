# Plan for the new Q-Manager

**Everything you keep on QDN in one place, and the files of your groups.** It should feel like a good file manager: quick, calm, nothing gets lost.

**Q-Drive and Q-Manager.** Q-Drive is your private drive: only you can open what is in it, until you share it with a person. Q-Manager shows what your names have put on QDN, public and private, and the files the members of your groups share with each other.

## 1. New code, in this repo

The old app is one file of 5,600 lines in which reading, publishing, folders and windows hang together, without a test. Most of its 49 faults ([OLD-FAULTS.md](OLD-FAULTS.md)) have three roots: an id made from the name, a list that is changed before QDN has answered, and one tree per kind that only knows what this device published. Repairing them means changing nearly every line, so new code is less work, and it can be tested. It stays in this repo with the history, because it is an update of the same app: same name on QDN, same old files.

TypeScript, React, MUI. The windows only know one door to the files (`src/source/source.ts`). Behind it stands QDN (`src/source/qdn`), or made-up files when the app is opened outside of Hub (`src/source/madeUp`).

## 2. Data on QDN

| What | Service, id | Content |
|---|---|---|
| A public file | by its kind: `IMAGE` (to 10 MB), `VIDEO`, `AUDIO`, `DOCUMENT`, else `FILE`; id `qmf_` + 26 random letters and digits | the file as it is, its name as filename and title |
| A private file | `FILE`, `qmp_…` | sealed; the filename is always `private.sealed` |
| A file for a private group | `FILE`, `qmg_…` | sealed with the group's key; the filename is always `group.sealed` |
| A file for an open group | by its kind, `qmo_…` | as it is |
| My list, one for all my names | `DOCUMENT_PRIVATE`, `qmf-list-v1` | sealed for one's own account: folders, and for each file name, kind, size, folder, pin, date and how it is sealed |
| The list of a private group, one for each name that put something there | `DOCUMENT`, `grp-<group>-files-v1` | the same for what this name put into the group, sealed for its members |
| The list of an open group | `DOCUMENT`, `gpub-<group>-files-v1` | the same, as it is |

- **Ids are random** and used once, so a new file can never replace another (F1–F5). They tell nobody the kind, the name or the group, only how a file is sealed.
- **`FILE`, not `FILE_PRIVATE`:** what goes into a private service, Hub takes only as one long text and not as a file it can send in pieces. Large private files would never get through.
- **One list for all names**, because a folder can hold files of several. It lies under the primary name: of several names that is the only one Core lets nobody sell or rename. Files go out under the name chosen in Hub, or another one. In a group each name has its own list, and only its owner can rename, move or delete a folder there.
- **The id of a group's list says whether it is sealed**, not what the group is at the moment: a private group can be opened, and an open one closed. What was sealed once stays in the sealed list, with its names, folders and keys, and only new things go into the open one. In a private group, an open list counts when it is from a member: it is from the time when the group was open.
- **Everybody can publish a list for a group.** So one of somebody else is only read up to 3 MB (20 MB unpacked), only places that exist are asked for, and an empty folder of somebody who isn't in the group doesn't show.
- **Lists are joined, not replaced.** Every line says when it was changed. Before a list is saved, the newest one is read again and both are joined line by line, so two devices don't undo each other. A list that couldn't be read is never replaced (F16), and what only the list on QDN knows stays, unless somebody deleted it (F49). What a later version writes and this one doesn't know is kept.
- **Two devices within the same minute:** before the node knows the first list, the second one replaces it. So the device remembers for an hour what it saved. When a newer list on QDN doesn't know it, it counts as a change again and waits to be saved.
- **A lost list can be made again.** Public files carry their name anyway. A sealed file carries it, and its key where that is needed, in title and description, sealed for the same readers.
- **Members' lists** are found with one search for all members. Files of somebody who left stay visible and say so.

**Sealing** uses two formats Hub already has, no third one:
- up to 50 MB (16 MB on a phone) the envelope with a key of its own, as `ENCRYPT_DATA_WITH_SHARING_KEY` and, for private groups, `ENCRYPT_QORTAL_GROUP_DATA` make it. Links to such files open in Hub 3.0.3, 3.1 and GO today;
- above that `streamed-v1`: Hub seals while it sends, so a film never stands in memory as a whole. Links to these don't open inside a chat yet, and the app says so instead of copying one. The list keeps a checksum, because this format doesn't notice changed data by itself.

The format of files in the new encrypted chats is good, but no Hub opens it from QDN, so links would open nowhere. The list says for each file how it is sealed, so it can be added later without touching old files.

**A known limit.** Somebody with a single name who sells or renames it leaves files and list behind with the old name, as with every app.

## 3. On the device

IndexedDB `q-manager-2`, for each account, and all of it sealed with a key that only Hub can open for this account, as safe as the sealed files on QDN:

- **changes that are not on QDN yet**, and the files that are on their way;
- **what the app knew last**, so that everything shows at once at the next start, before the node has answered: files, lists, names, what a file without a name turned out to be, and the last 1,000 small pictures. It is noted two seconds after the last news, and never when something couldn't be read. The node is asked all the same, and its answer takes the place of what was remembered. When the node says nothing, the app shows what it remembers and says that it isn't fresh.

**Small pictures** are made here, of photos, of a moment of a film and of the first page of a PDF, when a file comes into view. QDN has none, so the file itself is loaded for it. A sealed one is opened as if somebody looked at it, and its small picture is kept sealed like everything else. Limits keep that light:

- pictures and sealed files up to 12 MB with a node on the same computer, 6 MB with one elsewhere, 1.5 MB on mobile data;
- a film only when the node has all of it already, so that no node fetches a whole film for a small picture;
- PDFs up to 5 MB, and of those that lie open only one's own: they are drawn in the app itself, where a bad one could hold it up. A device that takes long for one isn't asked for more, and one the app stood still over isn't drawn unasked again;
- three at once, from the top, and nothing for what is out of sight by then. What isn't there or can't be opened is left alone for a while.

A few words stand in localStorage (`q-manager-2-…`): which hints were put away, which window was closed in the middle of publishing, and Hub's language. The old app's stores are only read.

**The device is no safe place.** An app's storage belongs to one node address. In GO and up to Hub 3.0.3 all apps share it, so every key begins with `q-manager-2`; from Hub 3.1.0 on each app has its own, which starts empty. So the app always shows what is only on the device, with a button to save it.

## 4. Old files and folders

Coming from 0.2.7 is part of every stage; the tests are C1 to C18 in [OLD-FAULTS.md](OLD-FAULTS.md#coming-from-027). Tried with the published 0.2.7 in the Chromium of Hub 3.0.3 and of 3.1.0: under the same name and node address a new version finds everything the old one kept, and reads it without changing it.

- **Files** are found on QDN by their old ids and the exact name, without a button (F20): `pub-`, `pvt-`, `p-`, `grp-`, `gpub-` and `q-manager-858-…`. Pictures from Hub's chat had the same ids; they are told apart by their kind and their ending, and left out (F39).
- **Folders, names and pins** come from the old list on the device and from its backup on QDN (`q-manager-filesystem-v1`, older `qmgr-db-backup`). Both are joined: what only one of them knows stays, and for a file in both the newer list counts. An empty list removes nothing: 0.2.7 writes one whenever its storage is empty. The old trees for public and private become one, where each file shows a lock or a globe.
- **Most people have no backup:** none for 58 of the 76 names that published with Q-Manager since March 2026, when backups came (several names can belong to one person). So the app offers to save folders that are only on the device, with one tap for 0.01 QORT, until that is done.
- **Hub 3.1.0 doesn't take along what apps kept in 3.0.3.** With a backup the folders come back, without one only the files do. The app then says so, and where the folders still are. Only Hub itself could bring them over.
- **Private files** can always be opened with one's own account, also when their name was only in a lost list: "Private file" with its date, and it can be named.
- **Nothing old is changed.** New names and folders for old files go into the new list, old links keep working.
- **An older Q-Manager** goes on showing its own list. It doesn't show new files, folders or names. What was deleted in the new one stays in its list and doesn't open.

## 5. Publishing, paying once, replacing, deleting, links

- Before anything is sent, every file gets its id and key, and what is needed to find it again is written down on the device (F3). Then each has its own state: waiting, on its way, on QDN, failed, not sure.
- "Not sure" and "failed" are looked up on the node, also among waiting transactions, before anything is sent again. "Go on" only sends what is missing, under the same id.
- **Hub needs the app to stay open** while it publishes: the files come out of its window. Whoever closes it sees at the next start which files are missing, and nothing was paid for those.
- The cost stands in the window before the button: 0.01 QORT for each file and for each list. Lists go first, so a file never stands on QDN without its place.
- One account can have 25 things waiting for a block. More go in portions of 25, with one approval each, and the app waits for the next block in between.
- Photos (JPEG, PNG, WebP) lose place, time and camera unless that is switched off. The picture itself isn't touched. Where it can't be done, as for HEIC and raw photos and for films, the window names the files. One that says it is a photo and can't be understood isn't published.
- Names, folders, moves and pins are kept on the device at once. They go to QDN with the next file, or together with one tap for 0.01 QORT.
- **Deleting** puts one byte in the place of the file, the only way QDN has, under the name that published it (F8). It lies open: so small a thing travels in the transaction itself, and every node can always tell that the file is gone. Only the private services of 0.2.7 take nothing that lies open, there it is sealed. The window says what goes, what stays, that it can't be undone and what it costs. Files of several names go together, and Hub asks once for each 25. A file leaves the list when QDN has taken the deletion, not before (F7); its line in the list goes with the next saving and costs nothing extra. QDN takes no single byte for websites and apps, so the app doesn't offer it there. In a group everybody deletes only their own files.
- **Replacing** puts a newer version in the place of a file, under the same id, so its links, name and folder stay. The window says beforehand that the old content goes for good. It has to be the same kind of file, because links say what they open, and it is sealed with the key of the one before, so the links that are out open it. A public file also keeps the name and the text that stand next to it: when its owner calls it something else by now, only they see that. Before the first try the app asks the node which version is there. Only then it can tell later whether the newer one arrived, and nobody pays twice. A large private file (above 50 MB, 16 MB on a phone) is sealed with a key and a start value that must never be used for a second content: somebody who has both could work out parts of them without the key. So its newer version is a new file, with a new id and a new key, the same name and the same folder. No link opens the old one, so none is lost. The old one is deleted afterwards, with a question of its own: only when the node itself says that the new one is there. When the new one doesn't get through, or somebody declines the second question, nothing is gone, and the card says what is still there.
- **Links** are the ones Hub 3.0.3, 3.1 and GO open today, `qortal://use-embed/…`. That of a private file carries its key: whoever has the link can open the file, and the app says so when it is copied. The key is taken from the file itself when an old list has a wrong one (F10). A file without a key of its own, as 0.2.7 made some, has no link until it gets a newer version (F27). A link to a file of a private group opens for its members while the group's chat is on the screen (F28). A link also says the size (`sizeBytes`), how long a film or a sound plays (`durationMs`) and how large a picture or a film is (`width`, `height`), as far as that is known here, so that a card can show it before the file is loaded. They are hints: what isn't known is left out, and a newer version under the same link can have others. A Hub that doesn't know these words passes over them.
- Every failure gives one reason in plain words and a button to go on.

## 6. Fitting Hub

Hub's colours, changing with Hub at once. Three layouts by width: places at the side from 900 px, a compact one from 600 px, the phone's below that, down to 320 px. Opened with `?groupId=`, the app starts in that group. It works in Hub 3.0.3, 3.1 and GO: what only newer ones can do is asked for first and left out if missing.

**Languages.** The 12 that Hub speaks: Arabic, Chinese, English, Estonian, Finnish, French, German, Italian, Japanese, Portuguese, Russian, Spanish. The app starts in Hub's language and changes with it at once, also while a window is open. Only the texts of the language that shows are loaded. Numbers, days and names in a row are written the way the language does it, and every text has the forms it needs for one, two or many. For Arabic the whole page turns round; names, pictures and texts keep their own direction. A test looks that no language lacks a text or a form, and the picture check that no word is cut off.

**Long lists.** Only what is near the window is drawn. With 10,000 files the first ones show after about a second, at the second start after about half of one, and a tick or a letter in the search takes one or two tenths.

## 7. Stages

1. The faults, this plan, a first version with made-up files. *(done)*
2. Reading everything: own, private, groups, old folders; opening every kind. *(done)*
3. Adding, folders, names, moving, saving the list. *(done)*
4. Deleting, links, a newer version under the same link, 12 languages, 10,000 files without waiting, a fast start. *(done)*
5. Only debugging, in Hub 3.0.3, Hub 3.1.0 and GO 0.0.23, with old data; a review by somebody who didn't write it; the release. *(done)*

## 8. Taken from Q-Drive

From its published version 1.1.0 (`main`, d503e35), adapted: Hub's colours and font (`src/hub-theme`), the frame's height (`src/hub/frame.ts`), menus, windows and messages (`src/components/common`, `src/state/toasts.ts`), status colours (`src/theme/tone.ts`), the views for PDF, pictures, sound and video (`src/viewers`), loading parts again after an update (`src/lib`), the script for the PDF files, and the rule for tap sizes (`e2e/targets.mjs`). From its `src/qortal/publish.ts`: cutting titles by bytes, reading what Hub calls failed, looking up what is not sure, waiting for room among 25 transactions, and listening to Hub's progress. Ideas only: the card for files on their way, dropping files, how a row is built, the picture check. Nothing from its unpublished work.

## 9. Open questions

1. **What belongs in My files?** Proposal: files of every kind. Videos and websites published with other apps get a view of their own, "From other apps". The many small notes apps write (comments, likes, settings) stay out.
2. **When is the list saved to QDN?** Proposal: together with the next file, or with one tap. Not after each change, because each time costs 0.01 QORT.
3. **Who can tidy up in a group?** Proposal: everybody deletes only their own files. Admins could hide a file of others in the group's list later.
4. **A newer version of a file under the same link?** 0.2.7 had "Edit publish" for it, with the faults F10 to F12. Proposal: yes, as "Replace with a newer version" in a file's menu. It says beforehand that the old content is gone.

Until they are answered, the proposals are what the app does.
