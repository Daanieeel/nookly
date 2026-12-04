# Module: Decks

A standalone module in the sidebar. Its page lays every deck out as a pile, decks with cards to study first.

## Deck (native entity)

Flashcards grouped into decks. The front and back of a card are small block editors, the one notes use, so a face can hold text, formulas, pictures and every other block. Cards are scheduled with FSRS, the algorithm Anki uses, and rated Again, Hard, Good or Easy.

Cards are records owned by the deck, not entities. They reach the CLI as the deck's `cards` child collection.

- **Writing:** one index card on the page. Write the front, Tab flips it, write the back, Cmd+Enter drops it onto the deck and a blank card slides in. Enter starts a new line.
- **Studying:** Space turns the card over, 1 to 4 rate it, Z undoes the last rating. Each rating button shows when the card comes back. A click on a picture opens it larger.

**Blocks:** a face is stored as a list of blocks next to the old `front` and `back` text, which also holds the markdown of the blocks. A card without blocks shows its text and gets blocks the first time it is edited. An image is a regular File used by the `/image` block, as in a note. The deck holds no relationship to its Files, and a deleted File shows the usual missing image state. The `cards` child collection takes `frontBlocks` and `backBlocks`; setting `front` or `back` as text replaces the blocks of that side.

**Relationship:** a Deck can be filed under at most one Exam (`deck-exam`), and then also shows on that Exam's Decks tab. It needs none.

## Export and Import

A Deck exports as a `nookly-deck` file (version 2): title and its cards, as text or as blocks. The pictures of the cards are embedded as base64, once per File. A picture whose File is missing, unreadable or only a path on this computer becomes a paragraph with its name. Scheduling and review history stay behind, so imported cards start as new. Import creates a new Deck, and the pictures as new Files in the chosen Space, whole or not at all. Version 1 files still import. Every Nookly file can be up to 100 MB.

**Anki:** a deck also imports and exports as an Anki package (`.apkg`), picked by the file's extension in the import dialog, the deck's export menu and the CLI (`export <id> --out deck.apkg`, `import --file deck.apkg`). It is read and written in place, so it can be larger than a Nookly file, up to 1 GB. Import creates a new Deck whose cards are its own cards, never a separate collection. Each note of a front and back type becomes one card: its first field is the front and its second the back. The HTML becomes text or blocks, and pictures and sounds become new Files in the chosen Space, once each. A picture the package does not hold becomes a paragraph with its name. Cards start as new; Anki's scheduling and review history are not read. What is left out is counted in the import preview: cloze notes and empty notes. A reversed note gives one card, and the cards of several Anki decks land in one Deck titled after the first. Both package layouts import (the older `collection.anki2` and the newest zstd one). Export writes the older layout with one note type, "Nookly Basic", so every Anki version opens it, and the cards arrive in Anki as new. A card is known to Anki by its Nookly id, so importing the same export again updates the notes instead of copying them. A package cannot be dropped or pasted into the import dialog, only picked, because it is read from its path.
