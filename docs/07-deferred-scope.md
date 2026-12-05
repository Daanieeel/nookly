# Deferred Scope

Do **not** build any of these unless explicitly told to. Each one was considered and deliberately deferred, not forgotten.

- **Syncing file contents.** Sync exists (opt in, see [the sync protocol](development/sync-protocol.md)), but only a File's metadata syncs. Its contents will go to S3 like storage (see [the decision](06-decisions-log.md#files-sync-as-metadata-only)).
- **Cloud backup through provider APIs.** Backup to a folder exists (see [the decision](06-decisions-log.md#backups-go-to-a-folder-and-restores-install-at-the-next-launch)), which reaches iCloud Drive, Google Drive and Dropbox through their desktop apps.
- **Anki study data and other note types.** Anki packages import and export for decks (see [Decks](03-modules/decks.md#export-and-import)), but only the front and back of a note. Review history, scheduling, cloze deletions and reversed cards, syncing with AnkiWeb and AnkiConnect are not built.
- **Git-backed local versioning, rollback, or persistent undo and redo.** Rejected because of attachment bloat. v1 has no durable history; undo and redo live in memory for the current session only (see [entity model](02-entity-model.md#no-version-history) and [the decision](06-decisions-log.md#no-git-backed-local-repo-and-no-version-history)).
- **Notifications and reminders.** Entirely out of scope, even though Tasks, Exams, Assignments, and Sessions have date fields. Do not build notification scheduling or delivery.
- **Task series.** Sessions have full recurrence (templates generating occurrences). Tasks only repeat by creating the next one when finished (see [Recurring Tasks](03-modules/tasks.md#recurring-tasks)), with no template or generated occurrences.
- **Runtime plugin architecture.** In v1, modules are compiled into the binary (see [philosophy](01-philosophy.md#compile-time-modules)). A dynamic module system that installs from inside the app is a future evolution, once the module API is proven.
- **Writing to Moodle.** The Moodle module only reads. Submitting assignments, posting to forums and any other change on the site are not built.
- **Per-Space Dashboards.** v1 has only the single global Dashboard. Dashboards that users create inside individual Spaces are a future feature.
- **Third party custom blocks.** Core ships a few custom blocks (see [Notes](03-modules/notes.md)); blocks contributed by community modules are future work.

## GoodNotes Import and the Handwritten Note Entity

A future feature, not v1. GoodNotes has no official public API (confirmed), so import is manual only: the user exports a `.goodnotes` file (or a plain PDF) and brings it into Nookly.

- **Plain PDF:** works today with no new work. It is just a regular File attachment and needs no special handling.
- **Native `.goodnotes` import:** richer, and deferred. It relies on an unofficial parser reverse engineered by the community (`goodnotes_re` / `parser-for-goodnotes`, an MIT-style hobby project with no vendor support) to extract real stroke data, structured text boxes and shapes, and synced audio, instead of a flattened page image.

**Design decision already made:** a `.goodnotes` import must **not** become a generic File. It becomes its own entity type, the **Handwritten Note**, distinct from both File and the standard Notes module. Its content is structured and extractable (real strokes, real text objects, possibly audio), so it should be indexable, searchable, and relatable like a first-class entity, not opaque like an attached document.

**Risk to raise whenever this is picked up:** it depends on an unofficial library, not maintained by the vendor, that parses an undocumented binary format. Any GoodNotes update could break it silently. Build it as an optional, best-effort feature behind its own boundary, and never let the core Files or Notes modules depend on it.
