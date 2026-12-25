# Changelog

All notable changes to Nookly are listed here.

## 1.9.0 (2026-12-25)

### Changed

- Groundwork for encrypted sync and shared Spaces: your pins and the order of your Spaces and modules are now kept as your own, so they can stay yours once a Space is shared.

### Fixed

- Fixed saving sometimes failing with "database is locked" when the app and the command line change your data at the same time. One now waits for the other.

## 1.8.3 (2026-12-17)

### Fixed

- Fixed importing an Anki deck whose cards use their own layout: the card now shows the question on the front and the answer on the back, with its pictures, instead of the card's ID on the front and the question on the back.

## 1.8.2 (2026-12-11)

### Fixed

- Fixed pages and notes sometimes taking very long to open right after changes from your other devices arrived.

## 1.8.1 (2026-12-08)

### Fixed

- Fixed the iPhone and iPad app freezing and then closing on pages with many large icons or pictures, such as Files.
- The Files page now shows placeholders while your files load instead of saying you have no files.
- Fixed scanning a document on the iPhone and iPad sometimes showing an error instead of asking you to name the scan.

## 1.8.0 (2026-12-05)

### Added

- You can now bring a deck in from Anki on iPhone and iPad. Choose Import Deck File on the Decks page and pick an Anki file (.apkg) to get a new deck with its cards, pictures and sounds. Cards start as new, and Anki cloze notes are left out and counted in the preview.
- You can now save a deck as an Anki file from its menu on iPhone and iPad, and open it in Anki.

## 1.7.0 (2026-12-05)

### Added

- Code blocks on the iPhone and iPad now show line numbers. You can turn them off in Settings.
- You can now report a bug or suggest an idea from Settings on iPhone and iPad. Write it up and Nookly opens GitHub with everything filled in, ready for you to send.

### Changed

- Add Module on iPhone and iPad now says what each module is, groups them as on your computer and finds them by what they do.

## 1.6.0 (2026-12-05)

### Changed

- The iPhone and iPad app now uses the same soft glass icons as Nookly on your computer, so each thing looks the same on both.

### Fixed

- Fixed the iPhone and iPad app closing right after opening when it had files waiting to upload.

## 1.5.1 (2026-12-05)

### Fixed

- Dialogs and menus now open and close much more smoothly, especially on pages with long lists.
- Dragging the divider between two side by side tabs is now smoother.

## 1.5.0 (2026-12-05)

### Added

- Adding a module now opens a gallery: browse modules as cards that each look like the module itself, search by what a module does, open one to see what you get, and add it to any of your Spaces right from there. Modules a Space already has show as added.

### Fixed

- Fixed the Space behind the module gallery sliding to another Space when you swiped on it.

## 1.4.0 (2026-12-04)

### Added

- Decks can now be imported from Anki and exported to Anki. Use the new Import button on the Decks page (or Import anywhere) and pick an Anki file (.apkg) to get a new deck with its cards and pictures, or choose Export as Anki Deck from a deck's menu to open it in Anki. Cards you import start as new, and Anki cloze notes are left out and counted in the preview.

## 1.3.7 (2026-12-04)

### Changed

- Tooltips now appear after you rest the pointer on something for a moment, so they no longer get in the way. Move to something right next to it and the next one appears right away.

## 1.3.6 (2026-12-04)

### Added

- A new warning button in the title bar lets you report a bug or suggest a feature. Write it up in Nookly and it opens GitHub with everything filled in, ready for you to send.

## 1.3.5 (2026-12-04)

### Fixed

- Fixed code blocks turning a typed quote into a curly quote, which broke the code and its highlighting.

## 1.3.4 (2026-12-03)

### Fixed

- Fixed a new task from the plus of a board column not starting in that column's status.

## 1.3.3 (2026-12-02)

### Fixed

- Fixed the sign in and sign up window staying open after you signed in, while your first sync was getting ready.

## 1.3.2 (2026-12-02)

### Added

- Code blocks now show line numbers. You can turn them off in Settings.

### Fixed

- Fixed code blocks wrapping long lines whatever the setting said. They now scroll sideways unless you turn on wrapping.

## 1.3.1 (2026-12-02)

### Added

- Added a setting to wrap long lines in code blocks. It is off by default, so long lines scroll sideways.

## 1.3.0 (2026-12-01)

### Added

- Icons now come to life: point at one, or at its button or row, and it plays a small animation of its own. They stay still if you turn on Reduce Motion.

### Changed

- Nookly has its own new icons across the whole desktop app, with a soft glass look.
- A Space without its own icon now shows a glass folder in its color.
- The button that customizes the sidebar now shows sliders, so it no longer looks like Settings.
- The corners in Settings now match: the window is rounded the same way as the search and the list inside it.
- On the Backup page, the button for your next step now stands out: choosing a folder first, then backing up.

## 1.2.3 (2026-11-30)

### Fixed

- Fixed pages taking up more and more space the more you edited them.
- Fixed files on iPhone and iPad sometimes being used before they had finished saving.

## 1.2.2 (2026-11-30)

### Changed

- Nookly on a Mac now needs macOS 10.15 or later.

### Fixed

- Fixed Nookly not opening on Macs with an Intel chip. If yours stopped opening after the last update, download it again and install it over the old one. Your data stays.

## 1.2.1 (2026-11-29)

### Added

- You can now bring a file in from Moodle right from a file block in your notes: choose From Moodle, then pick the course and the file.

### Changed

- A toggle heading now holds everything you write under it, other headings too. While you type inside, a gray area fades in to show what it holds.
- Leave a toggle with the down arrow on its last line, or click the line below it.
- Devices still on an older version show a blank line where a toggle heading ends.
- Empty file, picture, video and audio blocks look tidier in narrow windows.

### Fixed

- Fixed toggle headings losing their toggle when you changed their size by typing #.
- Fixed links to a block breaking when you typed # to turn it into a heading.
- Fixed the extra space at the right edge of the window's title bar.
- Fixed the server field in the account window breaking apart when you change the server.
- Fixed the bottom of the sidebar showing a box in the wrong colour, stripes and a hard edge. The list now fades out smoothly there.

## 1.2.0 (2026-11-28)

### Added

- Search now finds the words inside pictures, photos, scanned pages, handwriting and old Office files. Everything is read on your own device.
- With sync on, text read on one device can be searched on your other devices too.
- Your iPhone and iPad read PDFs, pictures and text files themselves. Office files get their text from your computer.
- Search on your phone now looks inside your files too.
- Files show an icon while they still wait to be read, and when they could not be read.
- A file that could not be read has a Try Again button.
- Files with a password open inside Nookly: PDF, Word, Excel and PowerPoint on your computer, and PDF on your iPhone and iPad. Type the password and their text becomes searchable. Nookly never saves the password. The list of files shows them with a large lock.

### Changed

- Files are read in the background, newest first. Files you added before are read once after this update.
- Reindex on the Files page now reads every file without search text again, while you keep working.
- Update Nookly on all your devices so file text can sync between them.

### Fixed

- Fixed many pictures and scanned documents never becoming searchable.
- Fixed a PDF with a password staying on Loading without asking for it.
- Fixed search getting slow, and holding up the rest of the app, when files contain a lot of text.

## 1.1.1 (2026-11-27)

### Added

- You can now delete your account from the screen that asks you to set up a second sign in step, if you would rather not.

## 1.1.0 (2026-11-25)

### Added

- One account can now sign in with an email and password (Nookly Signin), Google, GitHub and Notion. Connect and disconnect them in Settings, under Account.
- Pick which way of signing in gets your notices and sign in codes, and change its email whenever you like.

### Changed

- Every account now needs a second step when it signs in, also with Google, GitHub or Notion. A code by email is enough, and you are asked to set it up before syncing continues.
- Update Nookly on all your devices: older versions can't sign in or sync until you do. Nothing on them is lost.
- Changing how you sign in now asks you to confirm it's you first.
- How you sign in moved from the calendar connections to the Account page.
- Signing out now also removes your account's files from that device. A file your account doesn't have yet stays on it, so nothing is lost.
- Another device only has your data removed when you sign it out from your list of devices. After a password reset, a deleted account or a long break it stops syncing and keeps everything.
- While your first sync sends files, you can see how much of them has gone, even for one big file.
- "Keep a local copy", when signing out, can be ticked from anywhere on its row and is shown as a warning.
- A change that can't sync yet no longer asks you to decide anything. It stays on your device, Nookly keeps trying and tells you it is waiting.

### Fixed

- Fixed changes not syncing from a device whose clock is set wrong.
- Fixed some text pasted from other apps not syncing.
- Fixed a change that couldn't sync showing up as a removed item.
- Fixed files not coming back after signing out and in again on the same device.
- Fixed files not being sent after moving a device to another account, including ones left behind earlier.
- Fixed the app freezing for seconds while files download from your account.
- Fixed a first sync with many files stalling on "Too many requests".
- Fixed file sync problems showing "[object Object]" instead of what went wrong.

## 1.0.3 (2026-11-25)

### Fixed

- Fixed a new block order set with the command line or on another device sometimes changing back to the old order.

## 1.0.2 (2026-11-24)

### Fixed

- Fixed one side of a split becoming unclickable after dragging a tab from one group to the other.
- Fixed a group in a split turning black after hiding or showing the sidebar.

## 1.0.1 (2026-11-24)

### Fixed

- Fixed long labels pushing the edit time out of a note card on the Notes page.
- Fixed the list of headings on a page showing the text behind it. It now has a solid background.

## 1.0.0 (2026-11-23)

### Added

- Nookly's iPhone and iPad app is on its way. Sign in with the same account and your Spaces, tasks, pages, study, files and settings will be there, with sheets, haptics and gestures that feel at home on iOS.
- Changes you make on one device show up on your others as you make them, and everything keeps working offline and catches up within seconds once the server can be reached again.
- If you change the same thing on two devices, every device offers both versions side by side, and you keep one, both or a mix. Nothing is lost.
- When you sign in on a device that already has your things on it, Nookly asks whether to add them to the account or keep them out of it, makes a backup first, and shows how far it got on a page of its own until everything is in. Signing out removes the account's data from that device (attached files stay in Nookly's folder there) and keeps it in the account, or you can tick Keep a local copy to carry on using it on that device without an account.
- Settings, Account lists every signed in device by the name of the computer or phone and when it was last used, and you can sign one out from another. A device signed out this way has everything removed from it, so a lost device holds none of your things.
- On your phone, scan paper documents straight into a Space's files, then name, label and link them while they upload.
- Moodle works on your phone just like on your computer: sign in with your saved passwords, read your courses, pages, assignments, grades and forums, open files and import them into a Space, read what you opened before while offline, and see Moodle's deadlines on your calendar.
- In Files, New View makes a View from a name and the labels you search for and tick, with your filters and display, and it shows up on your other devices. A View shows only its own labels at the top, and you can find the files that still have no label.
- Jots open on the ones still to refine, with a Show refined button that adds the refined ones underneath. Every row has a Refine button, and pressing R on a selected row does the same.
- The Notes page starts with Continue cards for the notes you edited last, then groups your notes by course, label or when you last edited them, as cards, a list or the table. Display picks the layout, the grouping, whether Continue shows, and which of ID, Preview, Labels and Last edited to show.
- Files has a search field, an Unsorted view, added to each Space, for files that are in no course and have no label (you can rename or delete it), and Course and Attached to filters and groupings. A saved View keeps what you searched for.
- The same Jots, Notes and Files changes are on your phone.
- Your coding agent can now read and change Nookly's settings, make backups, check how syncing is going and see your connected calendars through the command line, and the open app shows a changed setting within a few seconds.
- On your phone, a magnifying glass in the top bar finds text inside a note or jot, like on your computer.
- On your phone, the slash menu has every block your computer has, including inline math, and you can edit Steps, Tree, Details, Stats, Progress, Timeline, Image, Video, Audio, File, Web bookmark, Embed and Linked item blocks right in the page.
- On your phone, calendar pages show a Back to Today button once today has scrolled out of view.
- Password fields on your phone have an eye to show or hide what you typed.
- Creating an account on Nookly's server now asks you to agree to the Terms of Service, with a link to the Privacy Policy. Accounts made earlier are asked once, and sync waits on that device until you agree.
- Before an update changes your data, Nookly now saves a full backup you can bring back from Settings, Backup, Restore. The last two are kept.
- You can now sign in or create an account with Google, GitHub or Notion, on your computer and your phone. New accounts still need the beta key, and an account made this way asks you to pick a username once.
- Accounts that sign in with a password now need an email address and ask for a second step: a code emailed to you, or one from an authenticator app. Pick a method in Settings, Account, Two-factor sign in, and keep the recovery codes it gives you in case you lose your phone. Accounts made with Google, GitHub or Notion are not asked. Email addresses from throwaway mail services are not accepted.
- Settings has a Legal page with the terms, the privacy policy, the imprint and the license, and the sign in and create account pages link to them.

### Changed

- Settings, Connections now shows how you sign in: the accounts you signed in with, like Google, GitHub or Notion, and your password.
- Creating an account on Nookly's server now asks for the beta key while Nookly is in its closed beta.
- The server you sign in to now starts as Nookly's own and can be changed under Settings, General. Sign out first to switch to another server.
- The sign in and create account windows are shorter and tidier, and scroll when your window is small instead of running off the screen.
- Dark mode now sits on a deep charcoal instead of pure black.
- Corners are a little rounder and softer across the app.
- The cloud in the title bar shows how syncing is going and turns green after a sync that moved something.
- New pages open at once.
- The pages and emails from Nookly's server (confirm your email, reset your password, share invites) now look like Nookly and work on a phone, with links to the legal pages at the bottom. Choosing a new password asks you to repeat it and shows how strong it is. A page that says it worked, like a confirmed email or a changed password, shows a green icon at a glance.
- Every list can be filtered by more of what its items have: pinned, created and updated everywhere, and its own details, like a recipe's kind and time, an exam's date and status, or when something went to Trash.
- Typing an item's short code like TSK in search first shows what contains it, then lists every item with that code, newest first.
- On your phone, a new calendar entry has a start and an end, each with its day and time, in the row of pills above the keyboard, and a longer entry is made by moving the end to a later day. The entry page works the same way.
- On your phone, the sign in and create account fields lock while you wait, and after a mistake the fields are marked and the button stays off until you have changed them.
- On your phone, the bar for saving changes to a page has bigger buttons, a Save button with an icon and a red Discard.
- On your phone, the floating bars sit higher with softer corners that match their buttons.
- On your phone, the dashboard mascot sits at the top right.
- A filter that finds nothing now shows a No matches message with a button to clear the filters, on every page that has filters.
- The highlighted row in a popover now has corners that match the popover.
- Settings, Account is shorter and easier to scan on your computer and phone: your account, devices and security each sit in one tidy block with short lines instead of long paragraphs.
- Sign Out is now shown as a warning, and asks with a few short lines about what happens instead of a paragraph.
- Change Password and Delete Account are now buttons that open their own window on your computer and a sheet on your phone, so their fields are no longer spread over the page. Change Password sits above Devices, and Delete Account comes last.
- Changing your password asks for the new one twice and shows how strong it is under the second field. It only advises: you can still pick any password that is long enough.
- Changes that need a look only show up on the Account page when there are some.
- Removed the Shared with me section, as sharing is not possible yet.
- Text fields for your name, email, password, search, locations and addresses now start with a small icon that shows what they are for.
- Password fields on your computer have an eye to show or hide what you type.
- Address fields show https:// for you, so you never have to type it. If you paste or type it anyway, it is not doubled.
- On your phone, buttons, chips and the eye on password fields now give a haptic feedback that fits what they do: a firm one for Sign Out and Delete, a soft tick for quiet buttons, a warning when a confirmation opens, and an error buzz when a field turns out wrong.
- Creating an account asks for the password twice, with a bar under it that shows how strong it is, and on your phone every field has its name above it and a red asterisk when it is required.
- Moodle has the same look as the rest of Nookly on your computer and phone: raised cards, calmer course headers, and the shared empty and error states.

### Fixed

- When Nookly and its server are on different versions, a request that fails now says which one needs updating instead of a message about the request being missing or invalid.
- On your phone, the Display button no longer drops onto a line of its own next to a long page title.
- On your phone, the cards on the Courses and Notes pages and other galleries stand out from the page, a note card with more labels than fit shows a ... badge, and file icons are coloured by type like on your computer.
- **The hidden sidebar is readable when it slides in.** Resting the pointer on the left edge shows it on a solid background with a clear shadow, no longer see through over the page.
- **Vim keys show their cursor again.** In normal and visual mode the cursor is a block over the character it is on.
- **Your cursor stays in its word** while someone on another device types earlier in the same line.
- **Names next to other people's cursors stay visible** in the first line of a page.
- **An empty Notes or Jots page has room around it** instead of touching the edges.
- **A quick swipe between Spaces goes through** even while Nookly is busy, instead of sliding back.
- Files on your phone download five at a time and no longer sit on Downloading for ever.
- Icons inside coloured buttons now match the label's colour, like the white trash icon on Move to Trash.
- The Agent settings text box is no longer cut off.
- Signing in closes the window straight away instead of spinning until everything has been sent.
- Keeping what is on a device out of your account no longer shows the page about bringing the device into your account, and a device with nothing on it skips that page too.
- The search field in Settings now follows the rounded corner of the window.
- Confirming your email from the link in the mail now shows in Nookly on your computer and phone right away, instead of staying unconfirmed for a long time.

## 0.75.3 (2026-11-17)

### Fixed

- Fixed line breaks in callouts, paragraphs and headings disappearing after you leave a note and come back.

## 0.75.2 (2026-11-13)

### Fixed

- Fixed text in PDF files sometimes not being selectable, especially while scrolling through a document.

## 0.75.1 (2026-11-13)

### Fixed

- Opening notes, jots, and lists while disconnected from Wi-Fi no longer pauses queries and leaves blank pages or loading skeletons.

## 0.75.0 (2026-11-10)

### Added

- Exporting a note, jot, task or assignment as a Nookly file now includes its images, videos, sounds and files, so they show up when you import it on another computer or send it to someone.

### Changed

- Nookly files can now be up to 100 MB to import.
- When saving a Nookly file, Nookly tells you if a file could not be included because it is missing.

## 0.74.0 (2026-11-10)

### Added

- The quick New task and New assignment windows now have a description below the title. You can write in it with every block, like on a page, before creating.

## 0.73.0 (2026-11-10)

### Added

- Agents using the Nookly command line can now read your Moodle courses, files, assignments, grades and announcements, and save a Moodle file to a place on your computer. They read only and use the Moodle sign in you saved in Nookly.

## 0.72.8 (2026-11-10)

### Changed

- The sidebar now slides in and out faster and more smoothly, including when it appears as you move the pointer to the left edge.

## 0.72.7 (2026-11-10)

### Fixed

- Opening and closing Settings no longer makes the app freeze for a moment.

## 0.72.6 (2026-11-10)

### Fixed

- Opening the saved views under Tasks or Assignments in the sidebar no longer makes the move handle and arrow of that item jump down. They stay beside its icon and title.

## 0.72.5 (2026-11-10)

### Fixed

- Dragging on the preview of a math block, equation, diagram, circuit or plot no longer picks up the whole block or drags its text. Mind map blocks still let you drag their ideas.

## 0.72.4 (2026-11-10)

### Changed

- The import dialog for Moodle files is calmer and easier to use with a keyboard or screen reader. Labels and the course are picked from searchable lists, with the course icons shown, instead of a long wall of chips and a plain menu. Suggested names and labels sit under their fields.

## 0.72.3 (2026-11-10)

### Fixed

- Fixed the Quick assignment shortcut and the Settings shortcut doing nothing until the dialog had been opened another way first.

## 0.72.2 (2026-11-10)

### Changed

- Search and Quick open now show the ID of every result, like NOT-94, next to its title, including recent items.

## 0.72.1 (2026-11-10)

### Fixed

- Opening and closing the New task dialog, and other dialogs, is no longer slow on a long list of tasks or assignments.

## 0.72.0 (2026-11-09)

### Added

- You can now attach a file by its path from the sidebar of any page, not only upload one. The file stays where it is, shows whether Nookly can find it, and can be copied into Nookly later from its page.

## 0.71.0 (2026-11-08)

### Added

- Files you added by path now show whether Nookly can find them: Available, Missing, or Not on this device. When a file moved, or was added on another device, Locate points Nookly at the same file on this device without changing anything on your other devices.

### Changed

- The actions on a file's page are grouped into opening it, where it lives, and changing it. Failed file buttons go back to normal after a few seconds, and a file that only exists as a link now offers Copy into Nookly.

## 0.70.0 (2026-11-08)

### Added

- Each group of related items in the sidebar of a note or jot now has its own plus button. It opens the list of that kind of item straight away, so you only pick which one to link.
- When you link something, you can now create a new item for the one you are on and link it in one go, for example a new note, task or deck, or an assignment or exam from a course.

### Changed

- The Relate to button is now called Link, and each step of the picker says what it asks.

## 0.69.0 (2026-11-08)

### Added

- You can now zoom out, zoom in and fit the relationship graph to your view, and the second ring opens fully visible.

### Fixed

- Fixed the relationship graph not scrolling up, down, left and right in one swipe when the second ring is on.

## 0.68.0 (2026-11-07)

### Added

- A new Mind map block. Write your ideas as an indented list and Nookly draws them as a map around the first line. In the preview, click an idea with branches to fold or open them, and drag any idea to move it together with everything under it. Reset layout brings back the automatic layout. Mind maps also show up in PDF, Word and OpenDocument exports, laid out automatically.

## 0.67.1 (2026-11-07)

### Changed

- Small behind the scenes tidy up. Nothing looks or works differently.

## 0.67.0 (2026-11-07)

### Changed

- The Calendar page in Settings now shows a small week that follows your choices, so you see the first day, the opening hour, the colour of today, the length of new items and the snap step change as you set them.

### Fixed

- The colour and intensity choices for the current day now work properly with screen readers.

## 0.66.1 (2026-11-06)

### Changed

- On Mac, Nookly now tidies the list of apps allowed to read your saved logins, so it no longer collects an entry for every old version.

## 0.66.0 (2026-11-06)

### Added

- Flashcards are now written in the same editor as notes, so a card can hold pictures, formulas, tables and more. Press Tab to flip the card, Enter for a new line and Cmd+Enter to add it to the deck.
- While studying, click a picture on a card to see it larger.
- Deck files now carry the pictures of their cards, so a shared deck arrives complete. Deck files can be up to 100 MB.

### Changed

- Cards you wrote before keep their text and turn into blocks the first time you edit them.

## 0.65.4 (2026-11-06)

### Fixed

- Calendar entries no longer show up in search, since they have no page of their own.

## 0.65.3 (2026-11-06)

### Fixed

- Nookly for Mac is now code signed, so updating no longer asks for your computer password again to reach your saved logins. This is not Apple notarization, so macOS may still show a warning the first time you open Nookly.

## 0.65.2 (2026-11-06)

### Changed

- The Mac version was not published for this release. Nothing else changed.

## 0.65.1 (2026-11-06)

### Fixed

- Links now always open in your default browser, never inside Nookly.

## 0.65.0 (2026-11-05)

### Added

- Drop files from your computer onto the Files page to import them, onto any page to attach them, or into a note or jot to place them right where you drop. A drop area shows where they will land.

### Fixed

- Fixed dragging a file onto Nookly covering the whole app with that file until you restarted.

## 0.64.4 (2026-11-05)

### Changed

- Moving an item to Trash no longer asks first. It happens right away, and a message with Undo appears so you can bring it back at once.

## 0.64.3 (2026-11-05)

### Added

- C is now a language you can pick for code blocks.

## 0.64.2 (2026-11-05)

### Changed

- A file now fills its page without a margin or border around it, the same as a file from Moodle.

## 0.64.1 (2026-11-05)

### Fixed

- Fixed opening a note sometimes showing "Something went wrong showing this view" until you pressed Try Again.

## 0.64.0 (2026-11-05)

### Added

- **Relationship graph.** A new button at the top of the details sidebar opens a graph of everything an item is linked to, with the item in the middle and how each link relates on the lines. Turn on Second ring to also see what those items link to. Click an item to open it, or `Cmd+click` to open it in a new tab. Items from other Spaces are marked with their Space.

## 0.63.2 (2026-11-05)

### Changed

- Behind the scenes cleanup of the PDF viewer. Nothing looks or works differently.

## 0.63.1 (2026-11-05)

### Changed

- Behind the scenes cleanup of how tabs are kept. Nothing looks or works differently.

## 0.63.0 (2026-11-05)

### Added

- **Name and label Moodle files as you import them.** Importing a file from Moodle now opens a window where you can rename it, pick labels and attach it to a course before it goes into your Space. Nookly suggests a name, a label for the course and its section, and the matching course.
- **Show in Nookly.** A Moodle file you already imported shows a Show in Nookly button instead of Import, which takes you to the file.

## 0.62.1 (2026-11-05)

### Changed

- **Steadier behind the scenes.** Small cleanups to keep Nookly stable. Nothing looks different.

## 0.62.0 (2026-11-05)

### Added

- **Page font and size.** Choose the font and size of the text in your pages under Settings, Editor, with a live sample that shows the change before you go back to your page.

## 0.61.2 (2026-11-05)

### Changed

- Small behind the scenes tidy up. Nothing looks or works differently.

## 0.61.1 (2026-11-05)

### Fixed

- **Closed unexpectedly message.** The message no longer shows up after an update for something that happened in an older version, and its buttons now fit inside the window.

## 0.61.0 (2026-11-04)

### Added

- **Moodle.** A new module that lets you read your university's Moodle inside Nookly. Browse your courses with their Moodle banners, open files in the same viewer as your Files, read assignments with your submission status and feedback, check your grades and read announcements and forum posts, without opening the website. Every page has an Open in Moodle button. You sign in inside Nookly, with your passwords from Apple Passwords on Mac, so single sign on works. Nookly only reads from Moodle and never changes anything there. You can sign out from the Moodle page at any time.
- **Import Moodle files.** A file from a course can be imported into your Space, next to Download.
- **Moodle deadlines on your calendar.** Connect the link from Moodle's Export calendar under Calendar connections, and its deadlines and classes show on your Calendar next to your sessions.
- **Copy a file's text.** Text, code and Markdown files have a copy button at the top right of the viewer.

## 0.60.0 (2026-11-04)

### Added

- **A new search.** `Cmd+K` now shows one list of results, best match first, instead of groups per Space. Each result shows its icon, title, Space and the line of text that matched. The top result is already selected, so `Enter` opens it.
- **Tabs for types.** Press `Tab` to switch between All, Notes, Tasks, Files and more, and `Shift+Tab` to go back.
- **Filters you type.** Type `in:` and pick a Space, or `#` and pick a label, and it becomes a chip that narrows the search. `Backspace` removes the last chip.
- **Open results in a new tab or the other side.** `Cmd+Enter` opens the selected result in a new tab, and `Cmd+Option+Enter` opens it in the other split group (`Ctrl+Enter` and `Ctrl+Alt+Enter` on Windows and Linux).

### Changed

- **Quick open matches search.** `Cmd+P` shows the same list as `Cmd+K`, but only looks at titles and keys, so it answers instantly. `Cmd+Shift+P` still runs commands.

### Fixed

- **Search is faster.** Search opens at once and shows results as you type, even with tens of thousands of items. Typing no longer waits before it starts looking.

## 0.59.0 (2026-11-04)

### Added

- **A tidier Settings.** The pages are now one flat list under short headings (Writing and study, Data and accounts, Power tools), and search sits at the top of the list. Press `/` to jump to it.
- **A Connections page.** Your external calendars have their own page in Settings, with a card for Google Calendar and iCloud that shows whether each one is connected.
- **Choose your theme by sight.** The theme and the file viewer theme are cards with a small preview.
- **Backup at a glance.** A card on the Backup page shows when the last backup was made, how big it is and where it is saved, and says clearly when a backup failed.
- **Shortcuts in a table.** All shortcuts are on one page with buttons to show only Navigation, Tabs, Create and the rest. A shortcut whose key was taken by another one is marked.

### Changed

- **LaTeX macros** have their own page under Power tools in Settings, and About moved to the bottom of the Settings list.

### Fixed

- **Your data folder opens in Finder on Mac.** The folder is now called Nookly, so you can double click it to browse your files. Nothing is moved or copied, and everything keeps working as before.

## 0.58.0 (2026-11-04)

### Added

- **Logs folder.** Settings has a new "Open logs folder" button. Nookly now keeps a short log of what went wrong, without anything you wrote, so you can attach it when you report a problem.
- **A report after an unexpected close.** If Nookly closes unexpectedly, the next launch tells you and offers a short report you can read, copy, or open as a GitHub issue. It holds the version, your system and what went wrong, never what you wrote, and nothing is sent unless you send it.

### Changed

- **Faster start and a smaller app.** Nookly starts quicker and takes less space, because screens and dialogs now load when you first open them.
- **Smoother when working with a lot of data.** Lists and searches no longer hold up the rest of the window, and Nookly no longer reloads everything each time you switch back to it.

### Fixed

- **Fewer unexpected closes.** When something goes wrong behind the scenes, Nookly now shows an error instead of closing.

## 0.57.2 (2026-11-04)

### Fixed

- **Reordering tabs on Linux.** Dragging a tab to reorder it, move it to the other side of a split, or open it in a new split now works on Linux. Reordering semesters by drag works there too.

## 0.57.1 (2026-11-03)

### Fixed

- **Module names in the sidebar.** The icon and name of each module no longer sit on top of the handle you drag to reorder them.

## 0.57.0 (2026-11-01)

### Added

- **One Space at a time in the sidebar.** The sidebar now shows only the modules of the Space you are in, as a simple list. Your Spaces sit in a row at the bottom: click one to switch, right click it to rename it, change its icon or color, or delete it, and drag to reorder. With more than four Spaces, the rest are under a three dot button.
- **Switch Spaces quickly.** Swipe left or right with two fingers on the sidebar, or press `Cmd+Option+Up` and `Cmd+Option+Down` (`Ctrl+Alt+Up` and `Ctrl+Alt+Down` on Windows and Linux). The list moves with your fingers, with the next Space coming in beside it. Let go before halfway, or after stopping, and it springs back. Flick, and it goes on to the next Space. Opening something from another Space switches the sidebar to it, and switching with a click or a key slides in the same way.
- **A hint for switching Spaces.** A quiet line at the bottom of the sidebar tells you about the swipe. It goes away for good the first time you use it.

### Changed

- **One plus button.** The plus at the bottom left of the sidebar adds a new Space or a module to the Space you are in. Trash and Collapse sidebar are now small icons next to your Spaces.

## 0.56.4 (2026-10-30)

### Fixed

- **Typing `^` in an empty code or math block.** The block no longer breaks when you type `^` followed by another key. The copy button on code blocks now has a name for screen readers.

## 0.56.3 (2026-10-30)

### Added

- **Fit Width for PDFs.** A new button in the PDF toolbar makes the page as wide as the viewer.

### Changed

- **Smoother PDF zoom.** Each zoom step now changes the size by the same share at every zoom level, so zooming in and out feels even. Pinching on the trackpad zooms around your cursor.

### Fixed

- **Faster PDFs.** Zooming and scrolling through long PDFs is quicker, and pages no longer jump around while they load.
- **Blank pages when zoomed far in.** Very large pages at a high zoom no longer turn blank.

## 0.56.2 (2026-10-30)

### Changed

- **Quick assignment keeps you where you are.** An assignment added with the quick assignment shortcut now opens in a new tab in the background, so you can keep working in your jot or note.

## 0.56.1 (2026-10-30)

### Added

- **Vectors in plots.** Draw an arrow between two points with `(0, 0) -> A` or `A -> B`. Name the points once, like `A = (1, 2)`, or write the coordinates out.
- **Named vectors in plots.** Name a vector with `a = 0 -> A`, where `0` is the origin, then draw sums and differences with `a + b` and `a - b`. A result can be named too, like `c = a + b`, and used in later lines.
- **Hidden lines in plots.** Start a line with `!#` and it still works, so other lines can use its points, vectors and values, but the plot does not draw it or list it in the legend. A line that starts with `#` is a comment.
- **Lines without a variable in plots.** A line like `z_1 = 2` is now drawn as a horizontal line, the same as `z_1(x) = 2`. A value that other lines use, like `a = 3` in `y = a x`, stays a plain value.

### Changed

- **Formulas in the plot legend.** The legend in the corner of a plot now shows each line as a formula, like fractions, roots and subscripts, in the app and in exports.

## 0.56.0 (2026-10-29)

### Added

- **Links to selected text.** Select text in a block, right click, and choose Copy Mention for Selection or Copy Link for Selection. Opening the link shows the page and selects that text. If the text has changed, the block is shown instead.

## 0.55.4 (2026-10-29)

### Changed

- **Links use readable IDs.** Copy Link now names the page by its short ID, like nookly://open/NOT-58, the same way mentions do. Show dictionary file now shows the file in Finder.

## 0.55.3 (2026-10-29)

### Changed

- **Your dictionary is a file.** Words you add to the spell checker are kept in a plain file, dictionary.json, which you can edit. Settings has a Show dictionary file button for it, like the settings file.

## 0.55.2 (2026-10-29)

### Changed

- **Settings navigation.** Pages under a category, like LaTeX under Editor and the shortcut groups, now hang on a guide line under it instead of showing an arrow icon.

## 0.55.1 (2026-10-29)

### Fixed

- **Pasted Nookly links.** A link that opens Nookly, like one from Copy Link, now becomes a clickable link when you paste it into a page, and clicking it opens what it points at.

## 0.55.0 (2026-10-29)

### Added

- **Spell checker.** Nookly can now underline misspelled words while you write and offer corrections on a right click, with Ignore Spelling and Add to Dictionary. It is off until you turn it on, and asks you once after this update. Pick several languages at once, and a page that mixes them, like English and German, is checked without any switching. Code, links and mentions are never checked.

## 0.54.0 (2026-10-29)

### Added

- **Links that open Nookly.** Right click an item or a block and choose Copy Link to get a link that opens Nookly right there when you click it in a browser, a chat or any other app. If Nookly is already open, the link opens in that window. The links only work on the computer they were copied from.

## 0.53.0 (2026-10-29)

### Added

- **Files by path.** Add a file to a page by its full path, such as /Users/you/Downloads/handout.pdf, with the new Path option. Nookly only reads the file, never changes it. If the file is moved, renamed or on a drive that is not connected, the block says so and keeps the path, so it works again once the file is back. You can edit the path or replace the file at any time.

## 0.52.0 (2026-10-29)

### Added

- **Open the agent folder in an AI app.** The Agent tab has an Open in button that lists the AI apps on your computer, such as Claude, ChatGPT, Cursor and VS Code, and opens your agent folder in the one you pick. The app you used last is listed first.

## 0.51.0 (2026-10-29)

### Added

- **Table row and column menus.** Right click the grip of a table row or column to copy a mention to it, add a row or column, duplicate, move, clear or delete it. Opening a mention of a row or column shows the table and marks those cells.

## 0.50.0 (2026-10-29)

### Added

- **Quick assignment.** Press Cmd+Shift+A, or Ctrl+Shift+A on Windows and Linux, to create an assignment from anywhere. While a session is running, it starts in that session's course and is linked to the session. You can change the shortcut in Settings.

### Changed

- **Shortcuts in Settings.** Shortcuts now have a page for each group, such as Navigation, Tabs and Create, and the editor keys like bold, headings and lists are listed too.

## 0.49.0 (2026-10-29)

### Added

- **Search the headings of a page.** On a long page, the section list at the bottom now has a search field. Type a few letters to find a heading, use the arrow keys and Enter to jump to it, and press Escape to clear the search.

## 0.48.0 (2026-10-29)

### Changed

- **Readable mentions.** A copied mention, a Markdown export and the command line now show a page by its short ID, like JOT-12 or NOT-4, instead of a long code. Mentions you made before keep working and open the same page.

## 0.47.0 (2026-10-29)

### Changed

- **Refining a jot opens it beside the note.** Choosing Refine into New Note now shows the jot and the new note side by side, so you can read the jot while you write the note, without switching back and forth.

## 0.46.0 (2026-10-29)

### Added

- **Duplicate a line.** Press Cmd+D, or Ctrl+D on Windows and Linux, in a page to copy the current line right below it. It works for text, list entries, tasks and lines of code, and one undo takes the copy away. The shortcut is listed in Settings under Shortcuts.

## 0.45.0 (2026-10-29)

### Added

- **AI Comment callout.** A new callout type, AI Comment, marks comments written by an AI, for example about what it changed when refining a jot. It has its own purple look, so you can tell it apart from the standard callouts at a glance. Pick it from the callout icon, or let your agent use it.

## 0.44.0 (2026-10-29)

### Added

- **Assembly in code blocks.** Assembly is now a language in code blocks, with colors for instructions, registers, labels, numbers, directives and comments. Typing asm or nasm after the three backticks picks it too.

## 0.43.2 (2026-10-29)

### Changed

- **Relationships in a fixed order.** In the details sidebar, related items are grouped in the same order every time: bookmarks, assignments, tasks, notes, jots, files, courses and so on, no matter when they were linked.

## 0.43.1 (2026-10-29)

### Changed

- **Copy Mention.** Copy Link on an item is now called Copy Mention, and Copy Link to Block is now Copy Mention for Block, because that is what they put on your clipboard.

## 0.43.0 (2026-10-29)

### Added

- **Sharing files.** A file now has a Share button in its details sidebar, and Share in its more actions menu, to send the file itself through the share menu of your computer.

## 0.42.2 (2026-10-22)

### Changed

- **Picking a session for a due date.** When an assignment is due before a specific session, you now pick it from a week of your calendar, so you can see which session is which. The due date menu also always opens below the field.

### Fixed

- **Due before the next session.** An assignment due before the next session now stays on that session once it starts, instead of moving on to the one after it.

## 0.42.0 (2026-10-21)

### Added

- **Plots.** Type /plot in a page to draw functions, points and lines in a coordinate system. Write one per line, like `f(x) = x^2 - 2` or `A = (1, 2)`, and the preview shows the grid, the axes, every curve in its own color and a legend. Set what a plot shows with `window: -10..10`, or `window: -10..10, -2..8` to set the height too. Plots come along into PDF, Word and OpenDocument exports.

## 0.41.0 (2026-10-21)

### Added

- **New task from anywhere.** Press Cmd+Shift+T, or Ctrl+Shift+T on Windows and Linux, to open the New task dialog wherever you are. You can change the shortcut in Settings.

### Changed

- **New Task in the command menu opens the task dialog.** Choosing New Task after Cmd+K now opens the same dialog as the Tasks page, with the title field ready for typing, instead of creating an untitled task.

## 0.40.1 (2026-10-21)

### Fixed

- **Inline math in exports.** Formulas inside text now show as real formulas in PDF, Word and OpenDocument files instead of raw LaTeX, with proper fractions and sums in PDFs and the export preview. Word files get real Word equations you can edit.

## 0.40.0 (2026-10-20)

### Added

- **Colored text in Notes and Jots.** Select text and pick Red, Orange, Yellow, Green, Blue, Purple, Pink or Gray from the color bar that appears below it, or remove the color again. Colors work together with bold, italic, highlights and links, and come along into PDF, Word and OpenDocument exports. Markdown files leave them out.
- **Page intervals for files.** A file in a page can now name the last page of its interval, such as pages 3 to 9, in a second field next to the first page. The file still opens on the first page.

## 0.39.3 (2026-10-20)

### Changed

- **Exports start on A4.** PDF, Word and OpenDocument exports now default to A4 for everyone. Letter and the other sizes are still in the Export dialog.

## 0.39.2 (2026-10-20)

### Changed

- **Cmd or Ctrl and a click on a file opens it in a new tab.** A file embedded in a page now opens inside Nookly in a new tab instead of in your default app. Open File on its toolbar still uses your default app.

## 0.39.1 (2026-10-20)

### Changed

- **Show settings file.** The button and command that open your settings file are now called Show settings file.

## 0.39.0 (2026-10-19)

### Added

- **Export Notes and Jots as PDF, Word or OpenDocument.** The new **Export...** option opens one dialog for every file format, Markdown included, with a preview of the pages as they will print. Pick the page size, orientation, margins and text size, and choose whether the title goes on top as a heading. Formulas, diagrams and circuits come out as pictures, and every other block keeps its look.

### Changed

- **Save as Markdown file moved into Export.** Markdown is now one of the formats in the Export dialog. Copy Page as Markdown and Export as Nookly Page stay where they were.

## 0.38.0 (2026-10-17)

### Added

- **Filter with OR.** Click **and** between two filters to switch it to **or**, and an item shows when it fits either one. Chips joined with **or** sit together in a box, and click **or** to switch back. A dotted **Add filter** placeholder after your filters is always there, with its own **and** or **or** in front, so the option is easy to spot. Saved Views remember it too.

### Changed

- **Clear filters has a fixed place.** The button, renamed from Clear all, now always sits in the row with the Filter button, above your filters.

## 0.37.6 (2026-10-17)

### Added

- **Filter assignments by when they were evaluated.** The new Evaluated at filter works like Completed at does for Tasks.

### Changed

- **Tasks' Completed filter is now called Completed at.**
- **Filters are listed alphabetically.** Every Filter menu now lists its filters in alphabetical order.

## 0.37.5 (2026-10-16)

### Fixed

- **Files scroll smoothly with many PDFs.** Large Spaces no longer lag or leave blank gaps while you scroll, and PDF previews appear a few at a time instead of all at once.

## 0.37.4 (2026-10-16)

### Changed

- **Notes and Jots scroll under their header.** The title, search and filters stay in view while the list scrolls, and the list no longer scrolls sideways.

### Fixed

- **Notes and Jots stay fast with thousands of entries.** Long lists open quicker, scroll smoothly and keep up while you type in the search field.

## 0.37.3 (2026-10-16)

### Fixed

- **Quick filters star a filter, not its choices.** Star a filter such as Course in the Filter menu to keep it next to the Filter button, where one click opens its choices.
- **Checkboxes keep their size.** The checkboxes in the Filter menu no longer get squeezed when a name is long.

## 0.37.1 (2026-10-16)

### Fixed

- **Pages fit better in split view.** Page headers with titles and buttons, such as the Calendar's, no longer get squeezed together when a page is narrow.

## 0.37.0 (2026-10-16)

### Added

- **Quick filters on Notes and Jots.** Star a filter such as Course in the Filter menu to keep it next to the Filter button, where one click opens its choices. Each page and Space keeps its own.
- **Notes on the Course page.** The five most recently edited Notes of a course, with Show more opening the Notes page on that course.

### Changed

- **A fuller Course page.** The page now runs from the notes editor to the stat tiles, Sessions, Assignments, Notes and Exams. Sessions is this week of your calendar with the course's own sessions standing out, and Assignments, Notes and Exams look as they do on their own pages.
- **The next session tile names the session.** It shows the session's name along with its day, time and how soon it starts.

## 0.36.0 (2026-10-16)

### Added

- **Find in a page.** Press `Mod+F` to search the page you are writing in. Selected text starts the search, Enter and Shift+Enter step through the matches and select each one, and you can match case, match whole words or use regular expressions. Open the replace field to replace one match or all of them, or pick Select All Occurrences to type over every match at once.

## 0.35.0 (2026-10-16)

### Added

- **Zoom a group.** Press `Mod+Shift+Enter`, or right click a tab and pick Zoom Group, to hide the other side of a split view and give the focused side the whole page. Press it again to bring both sides back.

## 0.34.18 (2026-10-16)

### Fixed

- **Split view tabs are spaced properly.** Fixed the spacing around the tabs in split view.

## 0.34.17 (2026-10-16)

### Changed

- **Wider pages on wide windows.** Notes and Jots use more of a large window instead of leaving wide empty sides.

## 0.34.16 (2026-10-16)

### Fixed

- **Formulas stay formulas.** A formula could come back as plain text with its dollar signs after a reload when its text ended in a space or a line break, when a digit followed it straight away, or when it held a dollar sign. They now stay drawn, and the edit box tidies the spaces around a formula when you finish.

## 0.34.15 (2026-10-16)

### Fixed

- **LaTeX is marked as part of Editor.** In Settings, the LaTeX page under Editor stays indented and now carries a corner icon that shows it belongs to Editor.

## 0.34.14 (2026-10-16)

### Fixed

- **Decks on the dashboard are no longer squeezed.** When a deck card is narrow, its name, counts and Study button stack instead of covering each other.

## 0.34.13 (2026-10-16)

### Changed

- **Tabs show the ID of their page.** A tab for a task, note or file now starts with its ID, such as TSK-14, so similar names are easy to tell apart.

## 0.34.12 (2026-10-16)

### Added

- **Say what a file is attached to.** On a file or bookmark, Relate to now offers Attached to, so you can link it to a page from the file's side.

## 0.34.11 (2026-10-16)

### Fixed

- **Search ignores accents everywhere.** Quick open, commands, search and every list in a menu find "Übungsblatt" whether you type "Übungs" or "ubungs", and whether the file name came from macOS or not.

## 0.34.10 (2026-10-16)

### Added

- **Upload a file straight from a page.** The attach menu in the details sidebar has an Upload File button at the top that adds the file to Nookly and attaches it in one step.

### Fixed

- **Long label names no longer squash their checkbox** in the label picker.

## 0.34.7 (2026-10-16)

### Fixed

- **Markdown files with a divider or front matter open again.** A `---` line no longer leaves the viewer empty.
- **Markdown files open dark by default,** like code and text files.
- **Markdown files no longer have extra space on the left.**

## 0.34.6 (2026-10-15)

### Added

- **Ungraded assignments.** A new Evaluation property, Ungraded or Graded, tells homework from graded work, in the create dialog and on the assignment. Only a graded assignment shows the Grade field and takes a share of the course grade, and the Grades report leaves ungraded ones out.
- **Formulas on their own line in deck cards.** Write `$$…$$` for a centred formula that can run over several lines, or use `\(…\)` and `\[…\]`. The card writer shows a preview as you type.

### Changed

- **The slash menu is easier to search.** `/h2`, `/heading2`, `/title` and `/header` find the headings, and typing letters in order such as `/bkmk` finds Web bookmark. Closer matches stay on top.

### Fixed

- **Dollar amounts in deck cards stay text.** "It costs $5 and $10" no longer turns into a formula, and `\$` shows a plain dollar sign.
- **Decks on the dashboard look better when space is tight.**

## 0.34.3 (2026-10-15)

### Fixed

- **Hiding the details sidebar in split view only affects your side.** The shortcut and the button now hide or show the sidebar of the side you are working in, and the other side stays as it was.

## 0.34.2 (2026-10-15)

### Fixed

- **The dashboard summary no longer repeats your next session.** When a session is about to start, it is mentioned once instead of twice.

## 0.34.1 (2026-10-15)

### Changed

- **Long pages render in full again.** Parts of a page scrolled out of view are no longer skipped, which brings back the page's normal scrolling and find behaviour.
- **Split view shortcuts no longer clash with text selection.** Split Right and Split Left are now `Mod+Alt+Shift+Right` and `Mod+Alt+Shift+Left` (Cmd+Option+Shift on Mac, Ctrl+Alt+Shift on Windows and Linux).

## 0.34.0 (2026-10-15)

### Added

- **Split view.** Work in two groups of tabs side by side. Right click a tab and pick Split Right, press `Mod+Alt+Shift+Right` (or `Mod+Alt+Shift+Left` for Split Left), use the new Split button next to Import (Split Left or Split Right), run Split Left or Split Right from the command palettes, or drag a tab to the right edge of the page. Each side keeps its own tabs, pins and history, the divider between them can be dragged (double click it to split evenly again), and `Mod+1` and `Mod+2` move between the sides. Your split comes back after a restart, and a narrow window shows one side at a time.

### Changed

- **Pages fit the space they get.** Lists, grids and the details sidebar now adapt to the width of their side of a split, or of the page when the sidebar is collapsed, instead of the whole window.
- **Long pages stay smooth.** Parts of a page that are scrolled out of view are no longer laid out until you get there.

### Fixed

- **Tabs work better with a screen reader.** Each tab is announced once, without its close button inside it.

## 0.33.31 (2026-10-15)

### Fixed

- **Long section lists scroll.** The section list in the floating progress pill stops growing at a comfortable height and scrolls when a page has many headings.

## 0.33.30 (2026-10-13)

### Added

- **Vim keys in pages (early version).** Vim controls for pages only, not the rest of the app. Turn on Vim keys under Settings, Editor to edit pages in normal, insert and visual mode with motions, operators, text objects and counts. A mode indicator shows where you are, and ? lists the keys.
- **Highlight text.** Type `==text==` or press `Mod+Shift+H` to highlight a selection, or pick Highlight in the Format menu or the command palette. Highlights work with bold, italic and inline math, and bold with italic no longer comes back with stray asterisks.
- **Your own LaTeX commands.** Define macros as a list under Settings, Editor, LaTeX, each with a live preview, and use them in every math block and inline formula. Mistakes show before you save, and copied or saved Markdown carries the commands it uses.
- **Pin table columns.** Pin the first columns of a wide table so row labels stay in view while the rest scrolls sideways.
- **Format code blocks.** The new Format button in a code block tidies its code for JavaScript, TypeScript, JSON, CSS, HTML, Markdown and YAML, and a setting can do it whenever you paste.
- **Open a file on a page.** A file in a note can open on a page you choose, so notes that link the same PDF can each start where they need to.
- **Choose how today is marked.** Settings under Calendar set the current day's colour (Primary or Neutral) and intensity (Low, Default or High) in the week, day and month views.
- **New Tab in the command palette.** Type "new tab" in Cmd+K or Cmd+Shift+P to open a new tab without the mouse.
- **Hide Trash from the sidebar.** The Customize sidebar menu now also hides the Trash row, next to the items it already hid and moved.

### Changed

- **The Dashboard sentence names the next session only.** It no longer counts the other sessions later in the day.
- **Attachments are grouped by type.** Notes, journals, sessions, courses and other attachments each get their own heading in the sidebar, like Relationships.
- **Search lists best matches first.** Typing `/in` in the slash menu shows Inline math first, and results that start with what you typed come before ones that only contain it.

### Fixed

- **Inline code and highlights leave cleanly.** Deleting everything inside one removes it, so the line is plain again, and the arrow keys step out of it at its end and at the start of a line.
- **Bullet points fixed.** An indented item keeps its letter or number, and a numbered list can start anywhere, like `b)`, `c.` or `12.`, and carries on from there.
- **Tab indents bullets.** Tab nests a bullet or numbered item under the one above it and Shift+Tab takes it back out, and nested items are now saved with the page instead of being lost. On the first item, Tab no longer jumps focus out of the editor.
- **PDFs and documents keep their sideways position.** A zoomed PDF or document comes back scrolled to the same spot across as well as down when you switch tabs.
- **Table controls stay in reach.** Scrolling a wide table sideways no longer carries its toolbar out of the editor.
- **Math blocks from the slash menu keep your text.** Inserting a Math block, Equation, Diagram or Circuit below a line that has more text above it no longer pulls that text into the block.
- **Cmd+Left works on lines with inline math.** It goes to the start of the line, and Cmd+Right, Home and End go to its end, instead of jumping to the top of the note.
- **Finished work is never overdue.** A done task or assignment with a past due date now reads "Yesterday" or "3 days ago" in lists and on the Dashboard, and tasks past their date that are done move out of the Overdue group.
- **The page lines up with the sidebar.** The main content now starts and ends at the same height as the navigation panel on the left.

## 0.33.11 (2026-10-13)

### Fixed

- **Search finds names with accents.** Typing `Ü` or `ubung` now finds a file called Übungsblatt in mentions, lists, the Trash and relationship suggestions, however the name was saved.

## 0.33.10 (2026-10-13)

### Fixed

- **The Dashboard calendar no longer overlaps the corner.** Its date header, current time line and scrollbar stay behind the mascot cutout when scrolled.

## 0.33.9 (2026-10-13)

### Fixed

- **Notes keep their scroll position when you switch tabs.** A long note no longer jumps to the bottom while it is still loading.

## 0.33.8 (2026-10-13)

### Fixed

- **Copy ID copies the readable ID.** It gives you the ID you see on the item, like TSK-12.

## 0.33.7 (2026-10-13)

### Fixed

- **PDFs keep their zoom when you switch tabs.** A zoomed PDF comes back at the same zoom and position, and spreadsheets come back on the same sheet.

## 0.33.6 (2026-10-13)

### Changed

- **Smaller cleanup.** Removed a one time What's new reset that already did its job.

## 0.33.5 (2026-10-13)

### Fixed

- **Typing after @ is fast again.** Mentioning with many sessions no longer lags.

## 0.33.4 (2026-10-13)

### Added

- **Open embedded files in Nookly.** Click a file in a page to open it, or use Open in Nookly on its toolbar.

## 0.33.3 (2026-10-13)

### Added

- **Copy ID in the right click menu.** Every item can copy its ID (like TSK-12), right below Copy Link.

## 0.33.2 (2026-10-13)

### Changed

- **The Dashboard calendar is a little shorter.** It keeps a minimum height of 800 pixels.

## 0.33.1 (2026-10-13)

### Changed

- **The Dashboard calendar opens earlier and stays tall.** It scrolls to two hours before now, and keeps a comfortable height even when you have no Jots.

## 0.33.0 (2026-10-13)

### Changed

- **A new Dashboard.** Below the greeting, Assignments, Tasks, Decks, Jots and today's calendar now sit side by side. Assignments and Tasks have tabs and show your four most important items, decks with cards to study today show a play button, and Jots list the oldest first.
- **Due dates on the Dashboard read naturally.** Within 10 days they say "Today", "Tomorrow" or "in 4 days", and further out they show the date.
- **The Dashboard sentence reacts to your day.** It greets you by name, skips sessions that already started, opens with what matters most (a session about to begin, an exam today or tomorrow), mentions cards to study and your oldest Jot, and folds everything that is quiet into one friendly line of links. Set your name in Settings under General.
- **Show more buttons are quieter.** Longer lists end with a faded button that opens the full list.
- **Dashboard links open the right page.** Counts in the sentence and "Show more" open Tasks, Assignments or Jots with the matching filters already applied.
- **Assignments "For today" is for the lecture.** It lists only assignments tied to a session that is today, including ones already submitted or graded, so you can find what you present.
- **Space and ID on the Dashboard.** Assignments, Tasks, Jots and decks show their Space, and rows have a copyable ID.

### Fixed

- **Tasks due today no longer go missing around midnight.** The Dashboard sentence could say nothing was due for a couple of hours after midnight.

## 0.32.6 (2026-10-11)

### Changed

- **Agent files sit in a file list with folders.** In Settings, the Agent tab now shows your files down the left instead of as tabs, and you can organize them in folders.

## 0.32.5 (2026-10-10)

### Fixed

- **What's new shows after updating from an older version.** If Nookly never noted which version you last saw, the update card and What's new dialog now appear instead of staying hidden.

## 0.32.4 (2026-10-10)

### Changed

- **The page has a border like the sidebar.** The main area now has the same outline as the left navigation, and it goes away with the sidebar collapsed.

## 0.32.3 (2026-10-10)

### Fixed

- **The titlebar no longer overflows.** A long page or space name now shortens instead of pushing the Settings button out of the window.

## 0.32.2 (2026-10-10)

### Changed

- **What's new tags are clearer.** "New" shows in green and "Improved" in blue.

## 0.32.1 (2026-10-10)

### Changed

- **What's new covers every update you skipped.** After a jump over several versions the dialog lists each one since the version you were on, newest first, instead of only the latest.

## 0.32.0 (2026-10-10)

### Added

- **Export tasks, decks and assignments.** Save one as a Nookly file from its more actions menu. A task takes its subtasks along, a deck its cards, and an assignment its status, due day and grade. Labels, links and review history stay behind.
- **Import them again.** The Import dialog now takes any Nookly file, shows what is inside (the status and dates of a task, the cards of a deck) and imports it as a new item. An assignment is filed under a course you choose.
- **Command line.** `nookly cli <type> export` and `nookly cli <type> import` work for notes, jots, tasks, decks and assignments.

### Changed

- The command palette entry is now **Import from File**, since it takes more than pages.

## 0.31.10 (2026-10-10)

### Added

- **Import a page.** The new Import button in the title bar (or Cmd+I) brings in a page exported from Nookly. Drop the file in, choose the Space, relate it to things you already have, and see what it contains before you confirm.
- **Share a page.** A Share button in the details sidebar of a page, and Share in its more actions menu, send it as Markdown or as a Nookly page file through the share menu of your system.
- **Nookly page files.** Export a page with everything on it, and bring it back with Import.
- **Agent files.** Settings has a new Agent tab with markdown files for your own coding agent. It starts with an AGENTS.md and a NOOKLY.md that explains how to work with Nookly. Files save when you leave the text.
- **Repeating tasks.** A task can repeat, and finishing it creates the next one.
- **Jot for the session now.** Cmd+Shift+J opens the jot of the session that is running right now, or tells you there is none.
- **Symbols and emoji.** Type a colon in a note and pick a symbol or an emoji, with the common ones ready right away.
- **Mention a page of a file.** Mention a file with @, press the right arrow or type #12 to pick a page, and clicking the mention opens the file on that page.
- **Move table columns.** Drag a column of a table to a new place.
- **Indent with Tab.** Tab and Shift+Tab indent and outdent text in a note.
- **Paste without formatting.** Cmd+Shift+V pastes plain text.
- **Open links with a click.** Cmd or Ctrl and a click opens links, images and files.
- **Scroll position per tab.** Every tab remembers where you were.
- **Hide board columns.** Hide a column on a board, and finished statuses in the open views.
- **Next assignment at a glance.** The Assignments item in the sidebar shows the next one that is due.
- **Open the settings file.** From the command palette or the Settings dialog.
- **Recalculate a formula.** A button on inline formulas recalculates their width.
- **Today in the calendar.** The current weekday is highlighted.
- **What's new.** After an update a card in the sidebar says it worked and shows what changed. Settings has the same button next to the version.

### Changed

- **Relating things is easier.** The Relate to picker now asks one thing at a time: what type, how, and which one. It suggests what belongs with the item, such as the notes of the same course, and shows sessions with their course and time.
- **Sessions are found by date and time.** Search by day or time (Mar 10, Tuesday, 9am) when you relate to a session, mention one, or pick one.
- **The @ menu is grouped by type.** Notes, files, sessions and the rest each have their own heading.
- **Mentions stay up to date.** Renaming a note, a task, a file or anything else updates the mentions of it.
- **Notifications look better.** They have a close button, a Clear all bar when there are several, and their own icon for success, warning, caution and error. Errors stay until you close them, the rest go by themselves.
- **Escape goes back.** In a file it returns to the list instead of leaving full screen.
- **Files from a note stay with it.** A file you add to a note is connected to the note and its course.
- **Wide tables scroll sideways** instead of squeezing their columns.
- **The time field is easier to click.** A click anywhere in it starts at the hour.
- **Blocks added with the CLI open on their preview** for math, equations, diagrams and circuits.

### Fixed

- A PDF that comes back after being unavailable no longer leaves Nookly blank, and can be tried again.
- The menus for @ and / open again after you have closed them.
- Mentions of a file keep their name when the file is renamed.
- The caret no longer ends up inside the hidden code of a block that shows its preview.
- Long folder paths no longer run out of the Settings dialog.

## 0.18.46 (2026-10-09)

### Added

- Add markdown editor and settings areas to the feature request template

### Changed

- Note that multiple areas can be selected in the feature request template
- Show the multiple areas note as the area description in the feature request template
- Destroy editors in the default code language test so CI stops failing on a late timer
- Keep the scroll position and avoid flashing when zooming in a pdf

### Removed

- Remove the per note code language setting from the note sidebar

## 0.18.44 (2026-10-08)

### Added

- Add operation legend for circuit block

### Changed

- Jots created on a session link to the session's course
- Lettered lists keep their letters
- Lettered lists in jots and every markdown editor

## 0.18.40 (2026-10-07)

### Changed

- Linux bundle icon destination needs absolute path
- Small issues batch (#86)

## 0.18.23 (2026-10-06)

### Changed

- Refine into new note button
- Circuit gate labels inside gates, copy button, thinner overlines
- Backfill file viewer theme Light to defaults (#73)
- 67 linux app icon (#72)
- 65 next session excludes started (#71)
- 64 page padding notes jots only (#70)
- 63 assignment due session picker (#69)
- 66 relate task on create (#68)

### Documentation

- Update CHANGELOG.md

## 0.18.15 (2026-10-06)

### Changed

- Upgrade from 0.17.7 with rows of a deleted space
- Circuit block (#62)

## 0.18.6 (2026-10-06)

### Changed

- Grade report upgrade skips spaces that no longer exist
- Filter notes by course, pinned, last edited and created

## 0.18.3 (2026-10-06)

### Changed

- Grade report (#61)

## 0.17.11 (2026-10-05)

### Changed

- File viewer keeps its scroll position across tabs
- Repeat until a date as well as for a duration
- Assignments due before a course's next session
- Calendar blocks only show the lines that fit

## 0.17.7 (2026-10-05)

### Changed

- Math, equation and diagram blocks pasting back as code blocks
- Turn any block into every block it can hold

## 0.17.6 (2026-10-05)

### Changed

- Accept time and room on exams

## 0.17.5 (2026-10-04)

### Added

- Add file preview thumbnails

### Changed

- Image ocr returning no content & reindexing blocking the main thread

## 0.17.3 (2026-10-04)

### Changed

- Improve code quality & add more test coverage (#55)

## 0.17.0 (2026-10-03)

### Changed

- Weekly repeat select in new session dialog, term icons in semester setup
- Space color in view dialog, edit and remove semesters in setup, cmd+arrow history
- Number input with weeks or months interval for session repeat
- Repeat cadence and duration for new sessions
- Repeat control as filter style chip
- Larger repeat chip text
- Repeat chip fills dialog width
- Brighter clickable chip segments, centered content
- Cross-space view presets no longer ask for a space
- Save view dialog no longer asks for a space
- Improved form error states (#53)
- Tabs (#54)

## 0.15.1 (2026-10-03)

### Changed

- Save filters and display as page default from the floating bar

## 0.15.0 (2026-10-03)

### Changed

- Main calendar arrow keys (#45)
- 33 mention search entity keys (#44)
- Paste files in markdown editor (#43)
- Session detail page (#42)
- Cross-space task and assignment overviews (#41)

## 0.12.2 (2026-10-02)

### Changed

- Filter button height and shortcut display

## 0.12.1 (2026-10-02)

### Changed

- Explain —yes flag correctly in agent-instructions
- Task view filters (#36)
- View presets (#37)

## 0.11.29 (2026-10-02)

### Changed

- Show keyboard shortcuts on the sidebar toggle buttons
- Turn typed arrows and comparisons into symbols in the markdown editor
- Draw the double arrows larger in the markdown editor

## 0.11.27 (2026-10-02)

### Changed

- Render only nearby pages in the pdf viewer so large pdfs stay smooth
- Import large files off the main thread and index their text in the background

## 0.11.25 (2026-10-02)

### Changed

- Clearer relationship picker with plain names, typed targets and session dates
- Let the cli edit a course's notes page through the course block commands

## 0.11.23 (2026-10-02)

### Added

- Add nookly cli jot refine, a generic entity action registry

## 0.11.22 (2026-10-02)

### Changed

- Update twinkleplop packages to latest patch
- Support headings up to h6 in the markdown editor

## 0.11.20 (2026-10-02)

### Added

- Add code block improvements

## 0.11.19 (2026-10-02)

### Changed

- Current time line spans all days with time label in gutter

## 0.11.18 (2026-10-02)

### Changed

- Name session jots and notes <Course> - <Session>, <date>

## 0.11.17 (2026-10-01)

### Changed

- Time input not adopting european time format (#32)

## 0.11.16 (2026-10-01)

### Changed

- Linux gpg signing (#29)
- Faster update checks (#28)

### Removed

- Remove space modules (#31)

## 0.11.13 (2026-10-01)

### Changed

- Bump zip from 4.6.1 to 8.6.0 in /apps/desktop/src-tauri (#26)
- Bump the minor-and-patch group in /apps/desktop/src-tauri with 11 updates (#25)
- Switch to tanstack packages (#27)

### Fixed

- Fix all day appointments in calendar

## 0.11.3 (2026-09-29)

### Changed

- Filter, group and order tasks and assignments by every field
- Validate view config written through the CLI
- Keep type inference for assignment ordering

## 0.11.1 (2026-09-29)

### Changed

- Truncate long backup file paths

## 0.11.0 (2026-09-29)

### Changed

- Back up the whole app to a folder (#24)

## 0.10.10 (2026-09-29)

### Added

- Add sorting options for courses

## 0.10.9 (2026-09-29)

### Changed

- Dragging sessions in edit menus

## 0.10.8 (2026-09-29)

### Added

- Add location field for create session dialog

## 0.10.7 (2026-09-29)

### Added

- Add professor field for courses

### Changed

- Enlarge recipe preview banner
- Fit more course cards per row on courses list

## 0.10.4 (2026-09-29)

### Changed

- Cmd+shift+b toggles the right detail sidebar

## 0.10.3 (2026-09-29)

### Changed

- Floating bar hidden behind sticky group headers on files page
- Replaced file image no longer shows old copy in notes

## 0.10.1 (2026-09-28)

### Fixed

- Fix collapsible sidebar

## 0.10.0 (2026-09-28)

### Changed

- Task assignment kanban views (#23)

## 0.9.1 (2026-09-28)

### Fixed

- Fix fullscreen titlebar

## 0.9.0 (2026-09-28)

### Changed

- Recipe tracking (#22)

## 0.8.10 (2026-09-27)

### Changed

- Wrap long label/value text in the Details block instead of scrolling it
- Indent the section navigator to reflect heading levels
- Rewrite CHANGELOG.md by hand for clarity and completeness

## 0.8.8 (2026-09-27)

### Changed

- Calendar improvements (#20)

## 0.8.0 (2026-09-26)

### Changed

- Calendar module (#19)

## 0.7.1 (2026-09-26)

### Changed

- Ocr for files (#18)

## 0.2.0 (2026-09-25)

### Changed

- Make file added field editable
- Filter list by label, expose labels via --fields, reject unknown flags
- Format FileDetailView.tsx

## 0.1.5 (2026-09-25)

### Changed

- Format sidebar.tsx
- Dependency updates (#16)

### Fixed

- Fix module & space dragging

## 0.1.3 (2026-09-25)

### Added

- Add smoke test step for macos to release pipeline

### Changed

- Format lib.rs

### Fixed

- Fix app crashes
- Fix release workflow

## 0.1.2 (2026-09-25)

### Changed

- Move to monorepo
- V0.1.0
- Separate dev data
- Never honor NOOKLY_DATA_DIR in a release build
- Update BookmarkSheet.tsx
- Back up the database right before a pending migration runs
- Update mod.rs
- Monorepo (#11)

### Fixed

- Fix table column misalignment in preference-keys.md

### Documentation

- Update AGENTS.md

## 0.0.0 (2026-09-24)

### Added

- Added shadcn lint
- Add colors positive and caution
- Added eslint-plugin-better-tailwindcss
- New blocks (#9)

### Changed

- Initial Commit
- First draft
- Second draft
- Sidebar
- Dashboard sentence
- Titlebar
- Kbd shortcuts
- Mascot placement
- Mascot cutout
- Mascot
- Sidebar
- Courses page
- Course pages
- Semester page
- Courses list page
- Cli
- Tables
- Table drag & drop
- Update TableRowHandles.tsx
- Code block syntax highlighting
- Reworked docs
- Block handles and plus button
- Page options
- Improved error/success feedback
- Right sidebar resizing
- Moved local storage keys
- Spotlight search
- Cmd+k filtering
- Filters
- Quick actions spotlight
- Bump dirs from 6.0.0 to 7.0.0 in /src-tauri
- Bump thiserror from 1.0.69 to 2.0.20 in /src-tauri (#4)
- Bump tauri in /src-tauri in the minor-and-patch group (#3)
- Improve markdown render performance (#6)
- Bump tauri-apps/tauri-action from 0 to 1 in the actions group (#2)
- Notes (#7)
- Auto updater (#8)
- Tasks (#10)

### Fixed

- Fix shadcn lint errors
- Fix right sidebar
- Fixed version check
- Fix windows & linux builds
- Fix app icon bundling

### Removed

- Deleted entity view

### Documentation

- Update 05-ui-ux-direction.md
- README & License
- Update AGENTS.md
