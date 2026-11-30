import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import type { Extensions } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { Entity, SessionOccurrence } from "#/lib/api/types.ts";
import { ArrowLigatures } from "./arrow-ligatures";
import { BlockSelection } from "./block-selection";
import { CodeBlockWithHeader } from "./code-block-extension";
import { CodeCompletion } from "./code-completion-extension";
import {
  Audio,
  Callout,
  Details,
  Divider,
  Embed,
  EntityCard,
  FileBlock,
  Image,
  Progress,
  Stats,
  Steps,
  Timeline,
  Tree,
  Video,
  WebBookmark,
} from "./custom-block-extensions";
import { FindInPage } from "./find-in-page";
import { letterListExtensions } from "./ordered-list-extension";
import { HeadingAnchors } from "./heading-anchors";
import { InlineCode, InlineMarkCleanup } from "./inline-mark-cleanup";
import { Highlight } from "./highlight-extension";
import { TextColor } from "./text-color-extension";
import { InlineMath } from "./InlineMath";
import { Emoji } from "./emoji-extension";
import { DeepLinkPaste } from "./deep-link-paste-extension";
import { DuplicateLine } from "./duplicate-line-extension";
import { spellController } from "../spellcheck/spell-controller";
import { Spellcheck, type SpellSource } from "../spellcheck/spellcheck-extension";
import { TabIndent } from "./tab-indent-extension";
import { Mention } from "./mention-extension";
import { SlashCommand } from "./slash-command-extension";
import {
  CircuitBlock,
  Diagram,
  Equation,
  MathBlock,
  MindmapBlock,
  PlotBlock,
} from "./source-block-extensions";
import { PinnedColumns } from "./table-pinned-columns";
import { Toggle, ToggleHeading } from "./toggle-extension";
import { UniqueBlockId } from "./unique-block-id";
import { SteadyTableView } from "./steady-table-view";
import { VimMode } from "./vim-extension";

export interface EditorExtensionOptions {
  spaceId: string;
  /// The page being edited. Empty for text that is not a page (a flashcard): a File added
  /// there is not attached to anything.
  pageId: string;
  /// Read live, so mentions and the "/" menu see entities loaded after the editor.
  getEntities: () => Entity[];
  /// Read live: the language a new code block in this page starts with, `null` for plain text.
  getNewCodeLanguage?: () => string | null;
  /// Read live: whether a File can be mentioned by page (see `hasPages` in `file-kind.ts`).
  /// Without it no file offers a page.
  hasPages?: (entity: Entity) => boolean;
  /// Read live: the occurrence behind a session, so the "@" menu finds it by its day and time.
  sessionOf?: (entity: Entity) => SessionOccurrence | undefined;
  /// Bound to a live document (`BlockEditor` with a live session), whose own history undoes.
  collaborative?: boolean;
  /// The spell checker the editor underlines with; the app's shared one by default.
  spellSource?: SpellSource;
  /// The hint on an empty line.
  placeholder?: string;
}

/// Every extension of the page editor, in one place so tests build the very same schema.
export function editorExtensions({
  spaceId,
  pageId,
  getEntities,
  getNewCodeLanguage = () => null,
  hasPages = () => false,
  sessionOf = () => undefined,
  collaborative = false,
  spellSource = spellController(),
  placeholder = "Type “/” for commands, or just start writing…",
}: EditorExtensionOptions): Extensions {
  return [
    StarterKit.configure({
      ...(collaborative && { undoRedo: false }),
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      // The line shown where a drop lands; the class colors it (see `styles.css`).
      dropcursor: { color: false, width: 2, class: "nookly-drop-cursor" },
      link: {
        openOnClick: false,
        autolink: false,
        protocols: [
          { scheme: "mention", optionalSlashes: true },
          { scheme: "nookly", optionalSlashes: true },
        ],
      },
      // Replaced by a dedicated `CodeBlockLowlight` extension below for syntax highlighting.
      codeBlock: false,
      // Replaced by `InlineCode`, which leaves the arrow keys to `InlineMarkCleanup`.
      code: false,
      // Replaced by `Divider`, the same rule saved as a `divider` block.
      horizontalRule: false,
      // Replaced by `letterListExtensions`, which also start from `a.` and `a)`.
      orderedList: false,
      listItem: false,
    }),
    ...letterListExtensions,
    CodeBlockWithHeader.configure({
      defaultLanguage: "plaintext",
      getNewLanguage: getNewCodeLanguage,
    }),
    Placeholder.configure({ placeholder }),
    // `cellMinWidth` is the narrowest a column gets before the table scrolls sideways.
    TableKit.configure({
      table: { resizable: true, cellMinWidth: 120, View: SteadyTableView },
    }),
    PinnedColumns,
    VimMode,
    UniqueBlockId,
    HeadingAnchors,
    ArrowLigatures,
    Highlight,
    TextColor,
    InlineCode,
    InlineMarkCleanup,
    FindInPage,
    BlockSelection,
    SlashCommand.configure({ getEntities }),
    CodeCompletion,
    Mention.configure({ getEntities, hasPages, sessionOf }),
    Emoji,
    TabIndent,
    DuplicateLine,
    DeepLinkPaste,
    Spellcheck.configure({ source: spellSource }),
    Callout,
    Timeline,
    Progress,
    Tree,
    Steps,
    Stats,
    Details,
    Divider,
    TaskList,
    // One level only: a checklist block stores one item per line.
    TaskItem.configure({ nested: false }),
    Toggle,
    ToggleHeading,
    InlineMath,
    Equation,
    MathBlock,
    Diagram,
    CircuitBlock,
    PlotBlock,
    MindmapBlock,
    EntityCard.configure({ spaceId, pageId }),
    Image.configure({ spaceId, pageId }),
    Video.configure({ spaceId, pageId }),
    Audio.configure({ spaceId, pageId }),
    FileBlock.configure({ spaceId, pageId }),
    Embed,
    WebBookmark.configure({ spaceId }),
  ];
}
