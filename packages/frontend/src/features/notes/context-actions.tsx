import { qk } from "#/lib/query-keys.ts";
import {
  IconBold,
  IconHighlight,
  IconClipboard,
  IconCode,
  IconCopyPlus,
  IconExternalLink,
  IconFileDownload,
  IconFileExport,
  IconItalic,
  IconLink,
  IconMarkdown,
  IconNotes,
  IconPlus,
  IconStrikethrough,
  IconTextSize,
  IconTransform,
  IconTrash,
} from "#/components/icons.tsx";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Selection } from "@tiptap/pm/state";
import type { ChainedCommands, Editor } from "@tiptap/react";
import { labelsAction } from "#/components/context-menu/entity-actions.tsx";
import {
  type EntityRecord,
  type MenuHelpers,
  type MenuSubItem,
  registerActions,
  registerEntityType,
} from "#/components/context-menu/registry.ts";
import { getEntity } from "#/lib/api/entities.ts";
import { renderPageMarkdown } from "#/lib/api/notes.ts";
import { copyDeepLink, copyEntityLink, copyText, readClipboardText } from "#/lib/clipboard.ts";
import { useState } from "react";
import { type BlockKind, convertedBlocks, isFlowBlock, turnIntoKinds } from "./block-conversion";
import { nooklyFileLabel, saveNooklyFile } from "#/features/portable/save-nookly-file.tsx";
import { ExportPageDialog } from "#/features/page-export/ExportPageDialog.tsx";
import { refineJotIntoNote } from "./refine-jot";
import { quoteFragment } from "../relationships/mention-utils";
import { selectionQuote } from "./quote-range";
import type { MisspelledWord } from "../spellcheck/spellcheck-extension";
import { SLASH_ITEMS, toListItem } from "./slash-command-extension";
import { SuggestionList } from "./suggestion-list";

declare module "#/components/context-menu/registry.ts" {
  interface ContextTargets {
    /// One top-level block of a page, right-clicked in the editor or its gutter.
    "note.block": NoteBlockTarget;
    /// The editor's empty canvas below or beside its blocks. `overText` when that
    /// spot is still inside the editable region, which brings its own Paste.
    "note.canvas": { editor: Editor; overText: boolean };
  }
}

export interface NoteBlockTarget {
  editor: Editor;
  /// The block's client id (`UniqueBlockId`), stable while the editor is open.
  blockId: string;
  /// The page the block belongs to.
  entityId: string;
  /// Saves pending edits, then maps the client id to the stored block's id, the
  /// one links point at. `null` if the block never got saved.
  resolveStoredId: (blockId: string) => Promise<string | null>;
  /// The misspelled word that was right clicked, for the spelling actions.
  misspelled?: MisspelledWord;
}

interface LocatedBlock {
  pos: number;
  node: ProseMirrorNode;
}

function locateBlock(editor: Editor, blockId: string): LocatedBlock | null {
  let found: LocatedBlock | null = null;
  editor.state.doc.forEach((node, pos) => {
    if (!found && node.attrs.blockId === blockId) found = { pos, node };
  });
  return found;
}

/// The text selected inside the right clicked block, which a link to the selection carries.
function selectedQuote({ editor, blockId }: NoteBlockTarget): string | null {
  const block = locateBlock(editor, blockId);
  return block ? selectionQuote(editor.state, block.pos, block.pos + block.node.nodeSize) : null;
}

/// What a label of a mention of selected text shows: the text, shortened.
const LABEL_CHARS = 60;
function quoteLabel(quote: string): string {
  const chars = Array.from(quote);
  return chars.length > LABEL_CHARS ? `${chars.slice(0, LABEL_CHARS).join("")}…` : quote;
}

/// The selected text, the stored id of its block and the page, for a link to the selection.
async function selectionLinkParts(target: NoteBlockTarget, helpers: MenuHelpers) {
  const quote = selectedQuote(target);
  if (quote === null) throw new Error("Nothing is selected");
  const [storedId, entity] = await Promise.all([
    target.resolveStoredId(target.blockId),
    helpers.queryClient.fetchQuery({
      queryKey: qk.entity.byId(target.entityId),
      queryFn: () => getEntity(target.entityId),
    }),
  ]);
  if (!storedId) throw new Error("Block not saved yet");
  return { quote, storedId, entity };
}

/// Every kind the block can turn into with its slash menu entry, so the picker
/// reads like the "/" and gutter "+" menus.
function turnIntoOptions(node: ProseMirrorNode | undefined) {
  return (node ? turnIntoKinds(node) : []).flatMap((kind) => {
    const slash = SLASH_ITEMS.find((item) => item.title === kind.title);
    return slash ? [{ kind, item: toListItem(slash) }] : [];
  });
}

/// The block picker itself (search field, icons, descriptions), in the popover
/// the menu leaves behind where it was opened.
function TurnIntoPicker({ target, close }: { target: NoteBlockTarget; close: () => void }) {
  const [options] = useState(() =>
    turnIntoOptions(locateBlock(target.editor, target.blockId)?.node),
  );
  return (
    <SuggestionList
      embedded
      searchable
      items={options.map((option) => option.item)}
      onSelect={(index) => {
        const option = options[index];
        close();
        if (option) turnInto(target.editor, target.blockId, option.kind);
      }}
    />
  );
}

/// Text kinds convert in place, unwrapping the block to plain paragraphs first so
/// every kind converts from every other one with all its lines and formatting.
/// Everything else is rebuilt from the block's content (`block-conversion.ts`).
/// Either way the result keeps the block's id, so links to the block still land on it.
export function turnInto(editor: Editor, blockId: string, kind: BlockKind) {
  const block = locateBlock(editor, blockId);
  if (!block) return;
  if (kind.flow && isFlowBlock(block.node)) {
    const chain = editor
      .chain()
      .focus()
      .setTextSelection({ from: block.pos + 1, to: block.pos + block.node.nodeSize - 1 })
      .clearNodes();
    kind
      .flow(chain)
      .command(({ tr }) => {
        const converted = tr.doc.nodeAt(block.pos);
        if (converted && "blockId" in converted.attrs) {
          tr.setNodeMarkup(block.pos, undefined, { ...converted.attrs, blockId });
        }
        return true;
      })
      .run();
    return;
  }
  const converted = convertedBlocks(block.node, kind, editor.schema);
  if (!converted) return;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      const [first, ...rest] = converted;
      const head =
        "blockId" in first.attrs
          ? first.type.create({ ...first.attrs, blockId }, first.content, first.marks)
          : first;
      tr.replaceWith(block.pos, block.pos + block.node.nodeSize, [head, ...rest]);
      tr.setSelection(Selection.near(tr.doc.resolve(block.pos + 1)));
      return true;
    })
    .run();
}

interface InlineMark {
  id: string;
  label: string;
  icon: React.ReactNode;
  mark: string;
  toggle: (chain: ChainedCommands) => ChainedCommands;
}

const INLINE_MARKS: InlineMark[] = [
  {
    id: "bold",
    label: "Bold",
    icon: <IconBold size={14} />,
    mark: "bold",
    toggle: (c) => c.toggleBold(),
  },
  {
    id: "italic",
    label: "Italic",
    icon: <IconItalic size={14} />,
    mark: "italic",
    toggle: (c) => c.toggleItalic(),
  },
  {
    id: "strike",
    label: "Strikethrough",
    icon: <IconStrikethrough size={14} />,
    mark: "strike",
    toggle: (c) => c.toggleStrike(),
  },
  {
    id: "highlight",
    label: "Highlight",
    icon: <IconHighlight size={14} />,
    mark: "highlight",
    toggle: (c) => c.toggleHighlight(),
  },
  {
    id: "code",
    label: "Inline code",
    icon: <IconCode size={14} />,
    mark: "code",
    toggle: (c) => c.toggleCode(),
  },
];

function formatItems({ editor }: NoteBlockTarget): MenuSubItem[] {
  return INLINE_MARKS.map((m) => ({
    id: m.id,
    label: m.label,
    icon: m.icon,
    checked: editor.isActive(m.mark),
    run: () => {
      m.toggle(editor.chain().focus()).run();
    },
  }));
}

registerActions("note.block", [
  {
    id: "turn-into",
    group: "type",
    label: "Turn Into…",
    icon: IconTransform,
    when: ({ editor, blockId }) => {
      const node = locateBlock(editor, blockId)?.node;
      return editor.isEditable && node !== undefined && turnIntoKinds(node).length > 0;
    },
    run: (target, helpers) =>
      helpers.openPopover((close) => <TurnIntoPicker target={target} close={close} />),
  },
  {
    id: "format",
    group: "type",
    label: "Format",
    icon: IconTextSize,
    when: ({ editor }) => editor.isEditable && !editor.state.selection.empty,
    useItems: formatItems,
  },
  {
    id: "duplicate-block",
    group: "edit",
    label: "Duplicate Block",
    icon: IconCopyPlus,
    when: ({ editor }) => editor.isEditable,
    run: ({ editor, blockId }) => {
      const block = locateBlock(editor, blockId);
      if (!block) return;
      // `UniqueBlockId` gives the copy its own id.
      editor
        .chain()
        .insertContentAt(block.pos + block.node.nodeSize, block.node.toJSON())
        .run();
    },
  },
  {
    id: "copy-block-link",
    group: "share",
    label: "Copy Mention for Block",
    icon: IconLink,
    successLabel: "Mention copied",
    run: async ({ blockId, entityId, resolveStoredId }, helpers) => {
      const [storedId, entity] = await Promise.all([
        resolveStoredId(blockId),
        helpers.queryClient.fetchQuery({
          queryKey: qk.entity.byId(entityId),
          queryFn: () => getEntity(entityId),
        }),
      ]);
      if (!storedId) throw new Error("Block not saved yet");
      await copyEntityLink(entity, storedId);
    },
  },
  {
    id: "copy-block-deep-link",
    group: "share",
    label: "Copy Link for Block",
    icon: IconExternalLink,
    successLabel: "Link copied",
    run: async ({ blockId, entityId, resolveStoredId }, helpers) => {
      const [storedId, entity] = await Promise.all([
        resolveStoredId(blockId),
        helpers.queryClient.fetchQuery({
          queryKey: qk.entity.byId(entityId),
          queryFn: () => getEntity(entityId),
        }),
      ]);
      if (!storedId) throw new Error("Block not saved yet");
      await copyDeepLink(entity, storedId);
    },
  },
  {
    id: "copy-selection-mention",
    group: "selection",
    label: "Copy Mention for Selection",
    icon: IconLink,
    successLabel: "Mention copied",
    when: (target) => selectedQuote(target) !== null,
    run: async (target, helpers) => {
      const { quote, storedId, entity } = await selectionLinkParts(target, helpers);
      await copyEntityLink(entity, quoteFragment(storedId, quote), quoteLabel(quote));
    },
  },
  {
    id: "copy-selection-deep-link",
    group: "selection",
    label: "Copy Link for Selection",
    icon: IconExternalLink,
    successLabel: "Link copied",
    when: (target) => selectedQuote(target) !== null,
    run: async (target, helpers) => {
      const { quote, storedId, entity } = await selectionLinkParts(target, helpers);
      await copyDeepLink(entity, quoteFragment(storedId, quote));
    },
  },
  {
    id: "delete-block",
    group: "danger",
    label: "Delete Block",
    icon: IconTrash,
    destructive: true,
    when: ({ editor }) => editor.isEditable,
    run: ({ editor, blockId }) => {
      const block = locateBlock(editor, blockId);
      if (!block) return;
      editor.commands.deleteRange({ from: block.pos, to: block.pos + block.node.nodeSize });
    },
  },
]);

/// Puts the cursor at the end of the page, on an empty paragraph: the last block
/// when it's already empty, a new one otherwise.
function focusNewBlock(editor: Editor) {
  const last = editor.state.doc.lastChild;
  const end = editor.state.doc.content.size;
  if (last?.type.name === "paragraph" && last.content.size === 0) {
    editor
      .chain()
      .focus()
      .setTextSelection(end - 1)
      .run();
    return;
  }
  editor
    .chain()
    .insertContentAt(end, { type: "paragraph" })
    .focus()
    .setTextSelection(end + 1)
    .run();
}

registerActions("note.canvas", [
  {
    id: "new-block",
    group: "create",
    label: "New Block Here",
    icon: IconPlus,
    when: ({ editor }) => editor.isEditable,
    afterClose: true,
    run: ({ editor }) => focusNewBlock(editor),
  },
  {
    id: "paste",
    group: "edit",
    label: "Paste",
    icon: IconClipboard,
    shortcut: "⌘V",
    when: ({ editor, overText }) => editor.isEditable && !overText,
    afterClose: true,
    errorLabel: "Couldn't paste, try again",
    run: async ({ editor }) => {
      const text = await readClipboardText();
      if (!text) return;
      focusNewBlock(editor);
      editor.view.pasteText(text);
    },
  },
]);

// --- Pages (Notes and Jots) as entities -------------------------------------

registerEntityType<EntityRecord>({
  types: ["note", "jot"],
  actions: [
    labelsAction(),
    {
      id: "refine-jot",
      group: "create",
      label: "Refine into New Note",
      icon: IconNotes,
      when: ({ entity }) => entity.type === "jot" && !entity.deletedAt,
      errorLabel: "Couldn't create Note, try again",
      run: async ({ entity }, helpers) => {
        await refineJotIntoNote(entity, helpers.queryClient);
      },
    },
    {
      id: "copy-markdown",
      group: "share",
      label: "Copy as Markdown",
      icon: IconMarkdown,
      successLabel: "Markdown copied",
      run: async ({ entity }) => copyText(await renderPageMarkdown(entity.id)),
    },
    {
      id: "export-page",
      group: "share",
      label: "Export…",
      icon: IconFileDownload,
      run: ({ entity }, helpers) =>
        helpers.openDialog((close) => (
          <ExportPageDialog entity={entity} open onOpenChange={(open) => !open && close()} />
        )),
    },
    {
      id: "save-nookly-page",
      group: "share",
      label: nooklyFileLabel("note"),
      icon: IconFileExport,
      run: ({ entity }) => saveNooklyFile(entity),
    },
  ],
});
