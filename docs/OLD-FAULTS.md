# Faults of Q-Manager 0.2.7

What goes wrong in the version that is on QDN now, each with the steps that show it and the place in its code. The list is the checklist for the new version: every fault gets a test there, named by its number (`F1`, `F2`, …). The last part, `C1` to `C18`, holds the tests for everybody who comes from 0.2.7 with files and folders.

**How it was found.** The published build was run in a browser against a stand-in node and a stand-in Hub that answer like Core 6.2 and Hub 3.0.3, and the source was read completely. Nothing was published. *Tried* means it was seen happening in the published build, *read* means it follows from the code and was not run. Places are in the branch of version 0.2.7: `M` is `src/Manager.tsx`, `multi` is `src/actions/PUBLISH_MULTIPLE_QDN_RESOURCES.jsx`, `single` is `src/actions/PUBLISH_QDN_RESOURCE.jsx`.

**The worst first:** F1, F3, F7, F8, F16 and F49 lose files, folders or money without a word.

**In the new version so far:** a test covers F1–F9, F13, F14, F16–F21, F23–F26, F29–F45 and F47–F49. F15, F27, F28 and F46 come with deleting, links and long lists (stage 4 in [PLAN.md](PLAN.md)). F10–F12 and F22 can't happen: the new version has no "Edit publish" (PLAN.md, question 4) and no import from a file. Of the last part everything is covered except C10 (copied links, stage 4) and C15 (GO, stage 5).

## Adding files

| | Steps | What happens | Place |
|---|---|---|---|
| **F1** tried | Public: publish `Harvest plan for the garden 2027.txt` and `… 2028.txt`. Or `report.pdf` and `report.docx`. Or `notes.txt` today and another `notes.txt` next month. | The list shows two files, QDN holds one: the later one has replaced the earlier one. The id is made of the first 20 characters of the name in lower case, without the ending. On the network 1,772 of 2,528 such ids are cut there. | multi:133-151 |
| **F2** tried | Publish `README`, `LICENSE` and `.profile`. | All three become `pub-q-manager-untitled`, only the last is left. | multi:133-151 |
| **F3** tried | Private: publish three files, the second one fails. | "Publish failed". The two that worked are paid for and on QDN, but not in the list, and nobody knows their names any more: QDN doesn't have them. "Publish all" again pays for all three: five files on QDN, three in the list. | multi:267-340 |
| **F4** tried | Publish a file with a long name. | The name is cut to 20 characters and its spaces become `_`: `Harvest_plan_for_the.txt`. | multi:133-143, single:194-202 |
| **F5** tried | Publish a file with a name of more than 16 Chinese or Japanese characters. | "Publish failed": the id is longer than the 64 bytes Core allows. | multi:133-151 |
| **F6** tried | Private or in a private group: publish an empty file. | "Unable to read file data for private encryption", and the whole batch stops. | multi:232-234 |
| **F9** tried | Open "Publish files". | A choice of about 40 technical kinds, "DOCUMENT" also for photos. No cost, no size check (a picture as IMAGE may have 10 MB), no word that a photo carries its place and time. After it the raw technical answer. | multi:360-451 |

## Changing a file ("Edit publish")

| | Steps | What happens | Place |
|---|---|---|---|
| **F10** tried | Open a file, "Edit publish", choose a file with another name. | QDN has the new content, the list keeps the old name and size. For a private file it also keeps the old key. Its owner can still open it, but a link made with that key would open for nobody (this last part read). | single:249-259, 395-404; M:3342-3400 |
| **F11** tried | The same with a private file, but choose no file. | "File published successfully!" Nothing was sent. | single:348 |
| **F12** tried | An account with two names: publish with the first, choose the second at the top, then "Edit publish". | A second file under the second name. The old one stays as it was, the list still shows it. | single:232, 386, 510 |

## Deleting

| | Steps | What happens | Place |
|---|---|---|---|
| **F7** tried | Choose a file, "Delete from QDN", decline in Hub (or the node fails). | The file is gone from the list, and still on QDN for everybody. | M:4393-4395 |
| **F8** tried | Two names: publish with the first, choose the second, delete the file. | "Selected files deleted from QDN". Paid for, but the byte went out under the second name; the file is still there. | M:4289-4386 |
| **F13** tried | Choose files, "Delete from QDN" (or "Remove"). | No question, no cost, no word about what goes and what stays. | M:4864-4891 |
| **F14** tried | A file's menu, "remove file"; a folder's menu, "remove directory". | "Are you sure you want to delete this file". It only leaves the list; on QDN it stays. For a folder it doesn't say that all files in it leave the list too. | M:5085-5126 |
| **F15** read | Delete a private file that was published in a kind without `_PRIVATE`. | The byte goes to another resource (`…_PRIVATE`), the file stays. | M:4278-4282, 4322 |
| **F17** read, sizes checked on the network | Delete a file, then let the list be searched again. | It comes back: a deleted file is recognised by a size of 1, but Core lists it with 32 (and more when it was encrypted). | src/storage.ts:700-711 |

## Folders, the list and its backup

| | Steps | What happens | Place |
|---|---|---|---|
| **F16** read, first half tried | Start while the node can't deliver the backup, publish the backup later. | A backup that could not be fetched counts as none, without a word. The new, emptier one then replaces it. | M:2823, 2792-2838 |
| **F49** tried | Start with an empty storage (new computer, other node address, or Hub updated to 3.1.0) and a good backup on QDN. Answer "Load Published Filesystem Backup?" with "Not now", make a folder, publish the backup when the bell asks. | The almost empty list replaces the good backup, and all folders in it are gone. The window before it says "Removed: None", because it compares with the list on the device. | M:2814-2821, 3625-3661 |
| **F18** tried | Settings, "Publish filesystem structure to QDN". | Nothing at all: `resolvedName` doesn't exist. | M:5308 |
| **F19** tried | Settings, "Import filesystem structure from QDN". | Nothing at all: `currentName` doesn't exist. Behind it, the keys of the private files would not be brought back. | M:5347 |
| **F20** tried | Settings, "Find previously published Q-Manager files". | "Import failed: currentName is not defined". So files that left the list can't be found again. | M:3129 |
| **F21** read, search checked on the network | Repair F20 and search as somebody whose name is part of another name. | Files of other people are listed as one's own: the search doesn't ask for the exact name. An error counts as "nothing found". | src/storage.ts:689-698, 850-860 |
| **F22** read | Settings, "Import filesystem" from a file. | Replaces the whole list without asking. Errors stay silent, also when saving. | M:5245, 5290 |
| **F23** tried | New folder with a name of only spaces; or `a/b`. | A folder without a name; a name that breaks the paths. | M:5155-5161 |
| **F24** tried | Publish `notes.txt` twice. | Two files with the same name, and nothing to tell them apart. | M:2937-3045 |
| **F25** tried | Open a private picture. | Its small picture and details are written into the list, so the red bell says the backup is out of date though nothing was changed. | M:2594-2700 |

## Links

| | Steps | What happens | Place |
|---|---|---|---|
| **F26** tried | A private file's menu, "copy embed link". | "Failed to copy: normalizeEncryptedSharingKeyResponse is not defined". Private files can't be shared at all. | src/embedLink.ts:340, 393, 430 |
| **F27** read | Repair F26 and copy the link of a file whose key isn't known. | It would publish the file again with a new key: a fee nobody was told of, and every older link stops working. | src/embedLink.ts:407-465 |
| **F28** read | Copy the link of a file of a private group. | The link doesn't say which group (Hub leaves it out), so it only opens while that group is on the screen. | src/embedLink.ts:23-35 |

## Opening files

| | Steps | What happens | Place |
|---|---|---|---|
| **F29** tried | Open a private `.json` file. | "Could not decrypt preview", or only one value out of it. | M:260-338 |
| **F30** tried | Open a private text in Russian, Greek, Chinese … | "Could not decrypt preview": it wants 80 % plain Latin letters. | M:239-258, 850-852 |
| **F31** tried | Open a file that the node doesn't have yet. | "Could not render image preview." No word that it is on its way, no progress, no second try. | M:1864-1883 |
| **F32** tried | Open a PDF. | It relies on the browser's own PDF window. Where there is none (tried in a browser without one, not yet in Hub): "Could not render PDF preview." | M:1892-1910 |
| **F33** tried | Open a private zip, or look for "Save" on any file. | "We do not have enough metadata for this file". No file can be saved to the disk. | M:1920-1975 |
| **F34** read | Open a long private film. | The whole film is held in memory three times before it starts. | M:812-820 |
| **F35** read | Open one of the oldest group files (`grp-q-manager-858-…`). | Shown as garbled text: it isn't recognised as encrypted. | src/utils.ts:71-117 |
| **F36** tried | Click a file once. | A page about "Embed type". Looking at the file takes a double click, which a phone doesn't have. | M:2214-2240 |

## Groups

| | Steps | What happens | Place |
|---|---|---|---|
| **F37** tried | Open Q-Manager from a group's chat. | It starts with one's own public files. The group has to be looked for. | M:2366, 1290-1345, 2547 |
| **F38** tried | A group with files of two members, open its tab. | "0". Only what was published on this device shows, never the files of the others. | M:3939-3948 |
| **F39** read | Let the list be searched again in a group with pictures in its chat. | Every picture from the chat comes in as a file: Hub's chat uses the same ids. | src/storage.ts:722 |
| **F40** tried | The node can't answer which groups one is in. | An empty choice, no reason, no second try. | src/App.jsx:107-119 |

## Starting

| | Steps | What happens | Place |
|---|---|---|---|
| **F41** tried | Decline the sign-in. Or the names can't be read. | "To use Q-Manager you need a registered Qortal Name", also for people who have one. No button to try again. | src/App.jsx:52-105, 164-179 |
| **F42** tried | An account with several names. | The chosen name is forgotten at every start. | src/App.jsx:52-105 |

## Look, phone and speed

| | Steps | What happens | Place |
|---|---|---|---|
| **F43** tried | Hub in light colours, or in another language. | Always dark, always English. | src/index.css, all texts |
| **F44** tried | A phone, 360 px wide: choose a file. | "Delete from QDN" lies outside the screen. After publishing, the technical answer makes the window wider than the screen and cuts off the button that closes it. | M:4805-4952, multi:440-451 |
| **F45** tried | A phone with more files than fit. | The list can't be scrolled with the finger on a file: every tile keeps the touch for itself. With that switched off, the same gesture scrolls. | src/ContextMenuPinnedFiles.tsx:514 |
| **F46** tried | 2,000 files. | 3.5 seconds until they show, 2.2 seconds for every tick. All tiles are drawn at once, every change copies the whole list. | M:2937-3045, 5020-5054 |
| **F47** read | Look for a file. | No search, no order by name, size or date, no dates, no list. | |
| **F48** read | Drop a file on another one by mistake. | A new folder "New Folder" with both in it. | M:3483-3500 |

## Worth keeping

Folders with a path at the top that files can be dropped on, choosing with Shift and Ctrl, pinned files, names of private files that never leave the device in the clear, the list as an encrypted backup on QDN, and a choice of the name to publish with.

## Coming from 0.2.7

The new version goes out under the same name, so everybody who has the old one gets it in its place. Nobody may lose a folder, a file or a link by that. Each line gets a test, named by its number.

*Tried* means: the published 0.2.7 made the data (or, for older shapes, they were made by hand), and a small page at the same address read it. The windows were built as Hub 3.0.3 builds them (a frame in Hub's own storage, Chromium 128) and as 3.1.0 does (a guest with a storage of its own, Chromium 152). Since stage 2 the new app itself is tried: `npm test` with every old shape on a stand-in node and Hub, and `npm run old-data` in a real browser, with a storage the published 0.2.7 wrote itself (`e2e/old-data.json`). With `--old <folder of 0.2.7>` the old version is started once more afterwards and has to find everything as it left it, with `--electron <program>` it runs in the browser of an older Hub.

| | Somebody comes with | The new version |
|---|---|---|
| **C1** tried | Folders, pins, private files and a group's files that are only on the device, with no backup on QDN. Same Hub, same node. | Shows all of it at the first start, and offers to save it to QDN, once, with the price. |
| **C2** tried | Only the second copy on the device (localStorage), no database. | As C1. |
| **C3** tried | Database and second copy of different age, or one of them broken. | The newer one counts, the database when they are equally old, a broken one is skipped. |
| **C4** tried | A list from before 0.2.0 (database version 1, no date), or one without its wrapper. | As C1. |
| **C5** tried | Names of private files in the private index, kept under the address or, older, under a name. | The files show their names. |
| **C6** | A backup on QDN, and an empty list on the device that is newer. 0.2.7 writes one at its first start in an empty storage (tried). | The folders of the backup are there. An empty or shorter list removes nothing. |
| **C7** | A backup that is older or newer than the list on the device, and knows other files. Also the older `qmgr-db-backup`. | Both joined: what only one knows stays, for a file in both the newer list counts. |
| **C8** | A backup that can't be read at the moment. | Says so, shows what the device has, and saves nothing over the backup. |
| **C9** | Files that are in no list, because the device is new or F3 lost them. | Found on QDN by their ids. Private ones stand there as "Private file" with their date, open with one's own account and can be named. |
| **C10** | Links copied before, to public and group files, and to private ones from versions before 0.2.6 (F26). Many stand in old chat messages. | They open, also after the file got a new name or folder: the file on QDN stays as it is. |
| **C11** tried | Somebody goes back to 0.2.7. | The old stores are exactly as they were, 0.2.7 shows all its folders. Where there was no old database, looking for it made none. |
| **C12** tried | Hub was updated from 3.0.3 to 3.1.0, no backup on QDN. The storage is empty, the old one still lies on the disk. | The files are there, without folders. The app says so, and where the folders still are. |
| **C13** | The same with a backup on QDN. | The folders are there, without a question. |
| **C14** tried | Another node address: `http` or `https`, one's own node or a public one. | As C12 or C13. |
| **C15** | GO, which keeps one storage per node address like Hub 3.0.3. | As C1. |
| **C16** | Several names on one account, or several accounts on one device. | Everybody sees only their own list, and each file under the name it belongs to. |
| **C17** | The first start comes from a group's chat (`?groupId=`). | Takes over everything just the same, and stands in the group (F37). |
| **C18** | A difficult list: 2,000 files, one file in two folders, two folders with one name, a folder called `a/b`, files deleted meanwhile, no "Root". | Nothing is lost, nothing stands there twice, and the start stays quick. |
