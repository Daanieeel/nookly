<!-- First instruction: throughout the session, scan the project for piled up `target` build directories (Rust and Cargo builds, for example `apps/desktop/src-tauri/target`) and any other stray build binaries. They grow to many gigabytes. Tell the user when they pile up, and ask before deleting anything. -->

# Nookly — Agent Instructions

Full project docs live in `/docs/`. Read `/docs/00-index.md` first, every session, before writing code for this project.

**Nookly is released. User data must be preserved at all costs; data loss is never acceptable.** People put their whole life into Nookly and trust it to keep that life organized and safe, so treat their data with the care of a bank or insurance. Every change to persisted state (schema, file layout, settings) needs a safe migration from the previous release, and nothing may silently drop, overwrite or corrupt existing data.

Migrations in `apps/desktop/src-tauri/src/db/migrations.rs` are append-only from the moment they exist, not just once released — editing or deleting one that already ran against any real database (a dev build counts) breaks it. Fix forward with a new migration, never rewrite an old one. `cargo test` enforces this (`db::migrations::history::migrations_are_append_only`); regenerate `EXPECTED_HASHES` only after a genuinely additive change.

When working on TODO items, bump the versions of our packages and apps yourself using SemVer standards.
Not every version will be released. However, it is important to bump versions on every patch or minor feature.
Do not touch the major version. Report back to the user if a major version bump would be necessary.

`CHANGELOG.md` is written by hand for the people who use Nookly, and the What's new dialog shows the section of the running version. When you fix or implement something a user would notice, add one short, plain line to the section of the version you bumped to (add `## x.y.z (YYYY-MM-DD)` if it is missing), under `### Added`, `### Changed` or `### Fixed`. Say what changed for them, not how: no issue numbers, no jargon, no commit wording.

A new feature users will notice also gets a card in `whats-new.json` (repo root), which is what the What's new dialog shows for the running version. An entry has `highlights` (each a short `title`, a one sentence `description`, an `icon` from `features/whats-new/icons.ts`, an optional `tag` of `New` or `Improved`, and an optional list of `shortcuts` like `["Mod+Shift+J"]`) and `more` for the smaller lines under `Improved` and `Fixed`. The version `title` and `summary` are strictly for big updates (see below); leave them out of everything else. Text is markdown, and a shortcut in code (`` `Mod+K` ``) shows as the system writes it. Newest version first. A version with no entry shows its `CHANGELOG.md` section instead. The dialog shows every version since the one the user last saw, so a jump over several versions lists them all: keep one entry per version you bump to, never merge them.

Write every `CHANGELOG.md` line and every `whats-new.json` text (titles, summaries, descriptions, `more` lines) for the user, not for developers. Say what changed for them, in plain and generic words. Leave out implementation details: no caches, indexes, refactors, libraries, data structures, or internal names. If the only honest description is technical, describe the effect the user notices, or leave the line out.

- Bad: "Added a persistent index for notes and jots that is rebuilt in the background on launch"
- Good: "Notes and jots now load faster on startup"
- Bad: "Fixed race condition in the sync queue when two devices write the same record"
- Good: "Fixed changes sometimes disappearing when editing on two devices"

**The version `title` and `summary` in `whats-new.json` are the exception, not the default.** They are a headline for a big update: a release with three or more highlights, or about five or more items in total (highlights plus `more` lines), where a reader needs the main feature names at a glance, such as "Spell checker, links that open Nookly and more". A patch, a single feature, a single fix or any release with fewer items gets neither. Never write one only to fill the slot.

- Bad: a patch with `"title": "A fix", "summary": "Opening a note no longer fails at first."` (the summary repeats the one line under it)
- Bad: `"title": "Behind the scenes", "summary": "A small cleanup. Nothing looks or works differently."` (a change nobody can notice is not release news, leave it out)
- Good: a patch with only `"more": { "Fixed": ["Fixed opening a note sometimes showing an error until you pressed Try Again."] }`
- Good: a big release with `"title": "A faster, simpler search"` and a `summary` naming the two or three things that changed

A good `title` is the feature names, short and in plain words. A good `summary` is one sentence of the buzz words, not a restatement of the highlights below it. Highlight cards are for features a user will notice and want to try. Fixes and small improvements go under `more`, one plain sentence each.

**After every version bump, `CHANGELOG.md` and `whats-new.json` must be brought up to date in the same commit.** The bumped version needs its `## x.y.z` section in the changelog, and an entry in `whats-new.json` as well: a card under `highlights` for a feature, or just a line under `more` (empty `highlights`, and no `title` or `summary`) for a smaller improvement or fix. A bump nobody can notice (a cleanup, a refactor) gets its `CHANGELOG.md` section but no `whats-new.json` entry and no "Nothing looks different" filler. Never leave either file behind the version in `package.json` otherwise.

**One branch is one version bump, not one bump per request.** A version is a release unit. Nobody can have seen a version that is not merged yet, so a follow-up change on the same branch or in the same session is never a new version and never a new entry for something users could not have seen. Before bumping, compare the version on your branch with the version on `main`. If your branch is already ahead, that version is yours and still unreleased: keep it, and fold the new work into its existing `CHANGELOG.md` section and `whats-new.json` entry instead of bumping again. Only bump when the branch is still on the same version as `main`. This refines the bump rule above.

When a follow-up changes or fixes something you added earlier on the same branch, edit or reword that existing line or card so it describes the final result. Do not add a second line for the tweak and never a `Fixed` line for a bug users never had. Add a new line only when the follow-up is a separate change a user would notice on its own. Before you finish, check that the unreleased version describes what ships, once.

- Bad: a mooing cow on scroll, then "moves left to right" as 0.65.1, then "now black" as 0.65.2, each with its own entry
- Good: one bump to 0.65.0 with one card, "A cow that moos as you scroll", reworded to say it is a black cow that walks across the screen

Desktop icons come from `packages/frontend/src/components/icons.tsx`, never straight from `@tabler/icons-react` (a test checks). The website takes the same ones through `apps/web/src/components/icons.tsx` (add the name there; a test checks that too). The primitives in `packages/ui` take them straight from `@nookly/glass-icons`, with `color="currentColor"` so they follow the text and `effects={false}`. A new icon is a new drawing in the `@nookly/glass-icons` repository (`/Users/daniel/Development/03_Personal/Open Source/glass-icons`, github.com/Daanieeel/glass-icons), released to npm before Nookly uses it, symbols too (arrow, plus, text formatting): thick solid shapes in front and, where the thing has a second part, that part faint behind. It is glass and the same picture at every size, with no separate small drawing (only the light effects are left out below 24 pixels); never a thin line drawing. Look at it at 14 and 16 pixels before using it. Every drawing also has a motion for hover: add it to `motion/` in that repository and run `bun run motion` there (the package's README says how; a test checks).

Quick map:

- Where does code go, how do imports work? Read `development/monorepo.md`.
- Building a new module? Read `01-philosophy.md`, `02-entity-model.md`, then the matching file in `03-modules/`.
- Touching sidebar/navigation? Read `04-navigation-spaces.md`.
- Building or fixing any UI? Read `05-ui-ux-direction.md`. Non-negotiable.
- Unsure if a decision was already made? Check `06-decisions-log.md` before deciding yourself.
- Tempted to add a feature (notifications, git, cloud sync, plugin loading)? Check `07-deferred-scope.md` first. Probably deferred on purpose.
- Ambiguous UX/product judgment call? Read `08-vision-and-motivation.md`.

Never modify existing primitive components or design tokens (`packages/ui`). Add new ones only. The primitives' classes live in `packages/ui/src/classes.ts`, shared with the phone, and count as part of the primitives.

Button or Badge `variant="outline"` is for rare, special-case emphasis only. Default to `secondary` or `ghost`.
Icon buttons containing no label always need a short tooltip explaining the action (e.g. "Open Page", "Delete Note" etc.).

When writing any form of copy, never use em or en dashes or use any form of hyphenated sentence structure.

**Never set text in all caps with wide letter spacing.** No `uppercase`, no `tracking-wide` or wider, no `text-transform: uppercase` labels, in the app, the website, slides or any other design. Labels use normal case.

Every new entity type, field, or relationship type MUST be exposed through the CLI automatically via its schema/relationship registration — never add a feature without also registering it in the schema layer the CLI generates from, and never hand-write a one-off CLI command for a specific module. If the generic list/get/create/update/delete/relate/describe pattern can't express a new feature, extend that generic pattern itself rather than bypassing i or ask the user about it.

Before you finish, run and fix: `bun run lint`, `bun run format:check`, `bun run typecheck`, `bun run test` and `cargo test` in `apps/desktop/src-tauri`. CI runs the same, plus a duplicate code limit (`bun run duplication`, under 1%).

Write the test first for every bug fix and behavior change, watch it fail, then change the code. A test that pins a known bug must say so, and a fixed bug flips its test to the intended behavior.

Changing persisted state also means:

- A new migration, hashed in `EXPECTED_HASHES`, plus a declaration in `db/upgrade.rs` (`DECLARED`) for any existing column it changes. Without it the upgrade check refuses to run.
- Run `cargo test db::upgrade_tests`. It upgrades every schema version through the real check.
- A change to the CLI schema or help text updates the snapshots: `NOOKLY_UPDATE_SNAPSHOTS=1 cargo test --lib cli::snapshot_tests`, then review the diff.

UI work: dialogs and menus get an axe test (`vitest-axe`, see `src/test/axe.ts`), and every permanent action uses `ConfirmPermanentDialog`.

Mobile UI (`apps/mobile`):

- Every desktop input gets a proper mobile translation that feels native to iOS: popovers, dropdowns and selects, comboboxes, date and time pickers, color and icon pickers, context menus and overflow menus. Selects and pickers are the shared bottom sheet, never a desktop style dropdown: a search field pinned at the top, full row touch targets of 44pt or more, sectioned lists with sticky headers, each row an icon (a tinted rounded square badge), a title and a subtitle (the desktop's details), and a checkmark on the chosen one. Pickers mirror the desktop input's own content (the desktop calendar, not the system date wheel). Never translate to native OS dialogs, alerts, action sheets or pickers, to inline accordions or expanding sections, or to plain unstyled dropdown lists. Confirmations, destructive ones included, are bottom sheets too, never dialogs. The system keyboard for text entry and the system `Switch` are fine. There is exactly one sheet implementation (`apps/mobile/src/ui/sheet/`); never add another. It has more than one way to present (bottom sheet, card, and on a tablet popover and dialog), chosen by the window, never by the screen.
- Tablet (`apps/mobile` in a window 600pt wide or more, D83): the desktop app made for touch, not a bigger phone. Its own shell (desktop sidebar, titlebar, tabs, split view, details pane), not phone screens with width checks. Pickers, selects, menus and context menus are popovers anchored to what opened them, keeping the bottom sheet's content (pinned search, icon rows with subtitles, checkmark); create forms, confirmations and bigger flows are centred dialogs, as on the desktop. No bottom sheets in a tablet window. Every page works in portrait and landscape and in any window size iPadOS allows; below 600pt wide the phone layout takes over.
- Motion copies iOS: springs, never fixed timelines, for anything a finger can touch while it moves. A touch stops a moving sheet, menu or drawer where it is, a release carries the finger's speed, drags follow the finger one to one with rubber banding at the limits, and Reduce Motion swaps springs for short fades. Every spring, duration and helper lives in `apps/mobile/src/ui/motion.ts`; never tune motion per screen.
- Components feel native to iOS, not like flat desktop widgets, while keeping Nookly's identity (its accent and status colours, its hierarchy and copy): semantic adaptive colours for surfaces, text and separators (`PlatformColor`, `useColorScheme`), the desktop's icons by name: the desktop draws its own (`@nookly/glass-icons`, named in `packages/frontend/src/components/icons.tsx`) and the phone uses the Tabler icon of the same name, so each thing keeps one icon (never SF Symbols or an icon for something the desktop gives a different one; `ui/kit/desktop-icons.test.ts` checks), continuous corner curves (`borderCurve: "continuous"`), blur and translucency for sheets and bars, and subtle depth between surfaces. Size for touch: every tappable element has a touch target of at least 44pt on iOS and 48dp on Android, and adjacent controls are spaced so they can't be mis-tapped. Respect safe areas, keyboard avoidance, Dynamic Type and accessibility roles and labels, and give every component its empty, loading and error state. All of it comes from the shared design tokens (colour, spacing, radius, typography, shadow) and base components in `apps/mobile/src/ui/`, never per screen tweaks.
- The phone runs Hermes, which lacks some newer JavaScript (`toSorted`, `toReversed` and the other copying array methods). Shared code may use them because `apps/mobile/src/polyfills.ts` adds them first thing; anything else new goes there too, with a test, before shared code relies on it. Jest runs on Node, so check a new language feature in the simulator.
- Settings pages and pickers are iOS grouped lists (`GroupedSection`, `ListRow`, `FormSection` on `Screen grouped`); item lists are plain lists (`Row`, `Section`). Never style a row per screen.

Branches are cleaned up after merge, always. Once a branch is merged (a PR, or an agent branch folded into another), delete it locally and on the remote (`git branch -d <branch>`, `git push origin --delete <branch>`) and remove any worktree it used (`git worktree remove <path>`, then `git worktree prune`). This covers branches and worktrees created for delegated agents too. Use `-d`, never `-D`: if git refuses because the branch is not merged, stop and check before deleting anything.

Report only checks, read them and do not silence them: `bun run coverage`, `bun run unused`, `bun run audit`, `bun run lint:rust:strict`.

When adding new features or tests and you want confirm everything works as intended, make sure to run those tests in isolation from the others. This way we are saving time when implementing that would have otherwise been wasted by waiting on tests that are not needed for the feature. CI will catch bugs or unwanted behavior that have cross-contaminated other features.

More specific skills are in `/docs/skills/`
