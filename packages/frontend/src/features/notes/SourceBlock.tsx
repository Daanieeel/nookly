import { IconAlertTriangle, IconArrowBackUp } from "#/components/icons.tsx";
import { Selection } from "@tiptap/pm/state";
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { type ComponentType, Fragment, useEffect, useRef, useState } from "react";
import { Button } from "@nookly/ui/components/button";
import { ErrorBoundary } from "#/components/error-boundary.tsx";
import { CopyButton } from "@nookly/ui/components/copy-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { cn } from "@nookly/ui/lib/utils";
import { useSetting } from "#/lib/settings/settings.ts";

/// What a block's own editing view is given: the stored drawing, the block's code
/// and a way to save a new drawing.
export interface InteractiveProps {
  drawing: string;
  source: string;
  onChange: (drawing: string) => void;
  /// Replaces the block's code, for a view that writes the code from what it drew.
  onSourceChange: (code: string) => void;
}

/// What a preview is given when its block keeps editor owned data beside the code: the
/// stored value and, in a page that can be edited, a way to save a new one.
export interface PreviewState {
  value: string;
  onChange?: (next: string) => void;
}

/// Data a preview keeps in an attr of its own, such as where the user dragged the nodes of a
/// mind map. Never part of the code, so every export and the CLI read the code alone.
export interface LayoutAttr {
  attr: string;
  /// The stored value after the code changed from `before` to `after`.
  follow: (before: string, after: string, value: string) => string;
  /// The value with nothing moved, or `null` when there is nothing to undo.
  reset: (value: string) => string | null;
  /// Tooltip and name of the button that resets it.
  resetLabel: string;
}

export interface SourceBlockOptions {
  label: string;
  icon: ComponentType<{ className?: string }>;
  /// Name of the source language on the toggle ("LaTeX", "Mermaid").
  sourceLabel: string;
  /// What the empty block's preview says instead.
  emptyLabel: string;
  /// Draws `source` into `element`, resolving to an error message or `null`.
  render: (
    source: string,
    element: HTMLElement,
    dark: boolean,
    state?: PreviewState,
  ) => Promise<string | null>;
  /// Center the preview, for a single display equation.
  centered: boolean;
  /// Tooltip and name of a button that copies the code, shown in every view.
  copyLabel?: string;
  /// A short guide to writing the code, shown below it on the code view.
  legend?: ComponentType;
  /// Data the preview keeps in an attr of its own beside the code.
  layout?: LayoutAttr;
  /// A third view between the code and the preview, where the block is edited by
  /// hand. It keeps its work in a `drawing` attr.
  interactive?: ComponentType<InteractiveProps>;
  /// Switches the interactive view off: its tab stays, disabled, with this as the
  /// tooltip, and a block saved on it opens as the code. The drawing is kept.
  interactiveDisabled?: string;
}

type View = "source" | "interactive" | "rendered";

/// The view a block's `view` attr resolves to: a view this version does not know, or an
/// interactive one that is switched off, opens as the code.
function viewOf(attr: string | null | undefined, options: SourceBlockOptions): View {
  const views: View[] = options.interactive
    ? ["source", "interactive", "rendered"]
    : ["source", "rendered"];
  // The attr is one of the views, or something stored by a newer version.
  const saved = views.find((v) => v === attr) ?? "source";
  return saved === "interactive" && options.interactiveDisabled ? "source" : saved;
}

/// Whether the block's code is hidden, so the caret must stay out of it.
export function hidesCode(attr: string | null | undefined, options: SourceBlockOptions): boolean {
  return viewOf(attr, options) !== "source";
}

function viewLabel(view: View, sourceLabel: string): string {
  if (view === "source") return sourceLabel;
  return view === "interactive" ? "Interactive" : "Preview";
}

/// Whether the app shows its dark theme right now, following theme switches.
function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setDark(document.documentElement.classList.contains("dark")),
    );
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);
  return dark;
}

/// Stops the browser from picking the block up when a drag starts anywhere but in its code.
/// Pressing a selected block makes the editor mark it draggable, so dragging a preview, the
/// header or a drawing would otherwise carry the whole block off (and swallow the pointer
/// moves a preview handles itself, such as dragging a mind map node). Text in the code can
/// still be dragged like in any code block.
function cancelDragOutsideCode(event: Event) {
  if (event.target instanceof Element && event.target.closest(".code-block-body")) return;
  event.preventDefault();
}

/// A code block that can also show what its code draws: LaTeX as a formula,
/// Mermaid as a diagram. The `view` attr (`source` / `rendered`) picks the side;
/// the code stays in the document either way, so switching loses nothing.
function SourceBlockView({
  node,
  updateAttributes,
  extension,
  editor,
  getPos,
}: ReactNodeViewProps) {
  // SAFETY: every node rendering this view is created with `SourceBlockOptions`
  // (`source-block-extensions.ts`).
  const options = extension.options as SourceBlockOptions;
  const Icon = options.icon;
  const Interactive = options.interactive;
  const Legend = options.legend;
  const views: View[] = Interactive
    ? ["source", "interactive", "rendered"]
    : ["source", "rendered"];
  const view = viewOf(node.attrs.view, options);
  const rendered = view === "rendered";
  const source = node.textContent;
  const dark = useIsDark();
  // The formulas are drawn again when the user's LaTeX commands change.
  const [macros] = useSetting("notes.latexMacros");
  const previewRef = useRef<HTMLDivElement>(null);
  // Added by hand: the wrapper takes its `onDragStart` from the editor and ignores ours.
  const wrapperRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrapper = wrapperRef.current;
    wrapper?.addEventListener("dragstart", cancelDragOutsideCode);
    return () => wrapper?.removeEventListener("dragstart", cancelDragOutsideCode);
  }, []);
  const [error, setError] = useState<string | null>(null);
  // The options object is a new one on every render of the node view; what is in it is not.
  // Depending on the object would redraw the preview on every selection change, which also
  // throws away a drag in progress.
  const { layout, render } = options;
  const layoutValue = layout ? String(node.attrs[layout.attr] ?? "") : "";
  const editable = editor.isEditable;
  // The effect below must not redraw just because the callback is a new one.
  const update = useRef(updateAttributes);
  update.current = updateAttributes;

  useEffect(() => {
    const element = previewRef.current;
    if (!rendered || !element || !source.trim()) {
      // Nothing to draw, so an error from earlier code no longer applies.
      setError(null);
      return;
    }
    let cancelled = false;
    const state: PreviewState | undefined = layout && {
      value: layoutValue,
      onChange: editable ? (next) => update.current({ [layout.attr]: next }) : undefined,
    };
    void render(source, element, dark, state).then((message) => {
      if (!cancelled) setError(message);
    });
    return () => {
      cancelled = true;
    };
  }, [rendered, source, dark, render, macros, layout, layoutValue, editable]);

  const resetTo = layout && rendered && editable ? layout.reset(layoutValue) : null;

  const replaceSource = (code: string) => {
    const pos = getPos();
    if (pos === undefined) return;
    const { state } = editor.view;
    const from = pos + 1;
    const to = pos + node.nodeSize - 1;
    editor.view.dispatch(
      code ? state.tr.replaceWith(from, to, state.schema.text(code)) : state.tr.delete(from, to),
    );
  };

  const show = (next: View) => {
    if (next === view) return;
    updateAttributes({ view: next });
    const pos = getPos();
    if (pos === undefined) return;
    // The code is hidden unless it is shown, so the cursor moves out of it; editing
    // puts it back at the end of the code.
    const { state } = editor.view;
    const hidden = next !== "source";
    const target = hidden ? pos + node.nodeSize : pos + node.nodeSize - 1;
    const selection = Selection.near(state.doc.resolve(target), hidden ? 1 : -1);
    editor.view.dispatch(state.tr.setSelection(selection));
    editor.view.focus();
  };

  return (
    <NodeViewWrapper ref={wrapperRef} className="source-block my-1" data-view={view}>
      <div className="code-block-header" contentEditable={false}>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <Icon className="size-3.5 shrink-0" />
          <span className="truncate">{options.label}</span>
        </span>
        <div className="flex min-w-0 shrink-0 items-center gap-1">
          {layout && resetTo !== null && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="muted"
                  size="iconSm"
                  aria-label={layout.resetLabel}
                  onClick={() => updateAttributes({ [layout.attr]: resetTo })}
                  className="size-6"
                >
                  <IconArrowBackUp className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{layout.resetLabel}</TooltipContent>
            </Tooltip>
          )}
          {options.copyLabel && (
            <Tooltip>
              <TooltipTrigger asChild>
                <CopyButton
                  value={source}
                  aria-label={options.copyLabel}
                  className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                />
              </TooltipTrigger>
              <TooltipContent>{options.copyLabel}</TooltipContent>
            </Tooltip>
          )}
          <fieldset aria-label="View" className="flex min-w-0 shrink-0 items-center gap-0.5">
            {views.map((name) => {
              const disabledReason =
                name === "interactive" ? options.interactiveDisabled : undefined;
              const tab = (
                <Button
                  variant={name === view ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={name === view}
                  disabled={!!disabledReason}
                  onClick={() => show(name)}
                  className="h-6 px-2"
                >
                  {viewLabel(name, options.sourceLabel)}
                </Button>
              );
              if (!disabledReason) return <Fragment key={name}>{tab}</Fragment>;
              // A disabled button gets no pointer events, so the tooltip hangs off a wrapper.
              return (
                <Tooltip key={name}>
                  <TooltipTrigger asChild>
                    <span>{tab}</span>
                  </TooltipTrigger>
                  <TooltipContent>{disabledReason}</TooltipContent>
                </Tooltip>
              );
            })}
          </fieldset>
        </div>
      </div>
      {/* The code is editable by being in the editor, like a code block's. Only hidden code says
          it is not, so the caret has nowhere to go in it: an element of its own that is editable
          would be a second one inside the editor's, which a browser can start a composition in
          (the dead key of `^`) instead of the editor. */}
      <pre
        className="code-block-body"
        hidden={view !== "source"}
        contentEditable={view === "source" ? undefined : false}
      >
        <NodeViewContent<"div"> as="div" />
      </pre>
      {Legend && view === "source" && (
        <div
          contentEditable={false}
          className="mt-1 space-y-0.5 px-1 text-xs text-muted-foreground"
        >
          <Legend />
        </div>
      )}
      {Interactive && view === "interactive" && (
        <div contentEditable={false} className="source-block-preview">
          <Interactive
            drawing={String(node.attrs.drawing ?? "")}
            source={source}
            onChange={(drawing) => updateAttributes({ drawing })}
            onSourceChange={replaceSource}
          />
        </div>
      )}
      {rendered && (
        <div
          contentEditable={false}
          onDoubleClick={() => show("source")}
          className={cn(
            "source-block-preview",
            // A mind map is dragged by its nodes; any other preview is only looked at, and
            // text that cannot be selected cannot be dragged.
            !layout && "select-none",
            options.centered && "justify-center text-center",
            error && "hidden",
          )}
        >
          {source.trim() ? (
            <div
              ref={previewRef}
              className="w-full min-w-0 overflow-x-auto overflow-y-hidden py-1"
            />
          ) : (
            <span className="text-sm text-muted-foreground">{options.emptyLabel}</span>
          )}
        </div>
      )}
      {rendered && error && (
        <div
          contentEditable={false}
          onDoubleClick={() => show("source")}
          className="source-block-preview items-start gap-2 text-xs"
        >
          <IconAlertTriangle className="size-3.5 shrink-0 text-destructive" />
          <span className="min-w-0 font-mono wrap-break-word text-destructive">{error}</span>
        </div>
      )}
    </NodeViewWrapper>
  );
}

/// The source block behind an error boundary: a block that cannot be drawn says why and can be
/// reloaded, instead of staying broken until the app is restarted. What it holds is the
/// document's, untouched.
export function SourceBlock(props: ReactNodeViewProps) {
  const [crash, setCrash] = useState<string | null>(null);
  return (
    <ErrorBoundary
      onError={(error) => setCrash(error.message)}
      fallback={(reset) => (
        <NodeViewWrapper className="source-block my-1" contentEditable={false}>
          <div role="alert" className="flex items-center gap-2 px-3 py-2 text-xs">
            <IconAlertTriangle className="size-3.5 shrink-0 text-destructive" />
            <span className="min-w-0 flex-1 wrap-break-word text-muted-foreground">
              This block could not be shown. Its content is safe.
              {crash && <span className="block font-mono text-destructive">{crash}</span>}
            </span>
            <Button variant="secondary" size="sm" onClick={reset}>
              Reload Block
            </Button>
          </div>
        </NodeViewWrapper>
      )}
    >
      <SourceBlockView {...props} />
    </ErrorBoundary>
  );
}
