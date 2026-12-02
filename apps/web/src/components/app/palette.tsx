"use client";

import { useEffect, useState } from "react";
import { Kbd as PlainKbd, KbdGroup } from "@nookly/ui/components/kbd";
import { Kbd } from "@nookly/frontend/components/kbd";
import {
  ActionGlyph,
  SPOTLIGHT_PANEL,
  SpaceGlyph,
  SpotlightEmpty,
  SpotlightFooter,
  SpotlightGroup,
  SpotlightHint,
  SpotlightInput,
  SpotlightItem,
  SpotlightList,
  SpotlightResultBody,
  SpotlightSurface,
  SpotlightTabs,
} from "@nookly/frontend/components/spotlight";
import { cn } from "@nookly/ui/lib/utils";
import { dictionary } from "@/content";
import type { Locale } from "@/lib/i18n";

const NO_ROW = "-";

/// How many of the sample pages the palette lists as recents before anything is typed.
const RECENTS = 4;

/// What each tab under the box shows, after "All".
const TAB_TYPES = [
  [],
  ["note"],
  ["task"],
  ["file"],
  ["jot"],
  ["bookmark"],
  ["assignment"],
  ["course"],
  ["session"],
];

/// The two Spaces of the sample, drawn as the app draws a Space: its icon in its color.
const SPACE_LOOKS = {
  studies: { color: "#ec4899", icon: "icon:School" },
  private: { color: "#22c55e", icon: "icon:Home" },
};

/// The command palette as the app draws it, with a student's sample pages in it, and live:
/// type to filter, pick a type, arrow keys to move.
export function PaletteMock({
  locale,
  decorative = false,
  entities,
  space,
  otherSpace,
}: {
  locale: Locale;
  /// A picture inside the hero, hidden from assistive technology: the box is out of the tab order.
  decorative?: boolean;
  /// The pages to list, where they are not the sample's own.
  entities?: readonly { type: string; key: string; title: string; icon?: string }[];
  /// The Space those pages are in, drawn as the app draws it.
  space?: { name: string; color: string; icon: string };
  /// The second Space the commands offer to go to.
  otherSpace?: { name: string; color: string; icon: string };
}) {
  const t = dictionary(locale).keyboard;
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState(0);
  // The palette scrolls its selected row into view once, as it mounts. This one sits far
  // down the home page, so that would drag the visitor down with it. It mounts with a
  // value that matches no row, and selects the first row right after.
  const [selected, setSelected] = useState(NO_ROW);

  const spaces = {
    studies: space ?? { ...SPACE_LOOKS.studies, name: t.spaces.studies },
    private: otherSpace ?? { ...SPACE_LOOKS.private, name: t.spaces.private },
  };
  const text = query.trim().toLowerCase();
  const types = TAB_TYPES[tab] ?? [];
  const matching = (entities ?? t.entities).filter(
    (entity) =>
      (types.length === 0 || types.includes(entity.type)) &&
      (text === "" || `${entity.title} ${entity.key}`.toLowerCase().includes(text)),
  );
  // Nothing typed and no type picked: the recents, as the app starts. Otherwise every page
  // that fits.
  const results = text === "" && tab === 0 ? matching.slice(0, RECENTS) : matching;
  const commands =
    tab === 0
      ? [
          { id: "new-task", label: t.commands.newTask, shortcut: ["⇧", "⌘", "T"] },
          { id: "new-note", label: t.commands.newNote },
          {
            id: "space-studies",
            label: t.commands.goTo(spaces.studies.name),
            space: spaces.studies,
          },
          {
            id: "space-private",
            label: t.commands.goTo(spaces.private.name),
            space: spaces.private,
          },
        ].filter((command) => text === "" || command.label.toLowerCase().includes(text))
      : [];

  const rowKey = [...results.map((r) => `recent-${r.key}`), ...commands.map((c) => c.id)].join("|");
  const firstRow = rowKey.split("|")[0] ?? NO_ROW;
  useEffect(() => setSelected(firstRow), [firstRow]);

  return (
    <div className={cn(SPOTLIGHT_PANEL, "@container")}>
      <SpotlightSurface
        shouldFilter={false}
        loop
        value={selected}
        onValueChange={setSelected}
        label={t.placeholder}
      >
        <SpotlightInput
          value={query}
          onValueChange={setQuery}
          placeholder={t.placeholder}
          tabIndex={decorative ? -1 : undefined}
        />
        <SpotlightTabs
          labels={t.tabs}
          index={tab}
          onChange={setTab}
          // A web page shows a scrollbar the app hides.
          className="scrollbar-none"
        />
        <SpotlightList>
          {results.length > 0 && (
            <SpotlightGroup heading={text === "" ? t.groups.recent : undefined}>
              {results.map((entity) => (
                <SpotlightItem key={entity.key} value={`recent-${entity.key}`}>
                  <SpotlightResultBody
                    entity={{
                      type: entity.type,
                      key: entity.key,
                      icon: "icon" in entity ? (entity.icon ?? null) : null,
                    }}
                    title={entity.title}
                    space={spaces.studies}
                  />
                </SpotlightItem>
              ))}
            </SpotlightGroup>
          )}
          {text === "" && (
            <SpotlightHint>
              {t.hint.before} <Kbd>{t.hint.space}</Kbd>
              {t.hint.middle} <Kbd>{t.hint.label}</Kbd>
              {t.hint.after}
            </SpotlightHint>
          )}
          {commands.length > 0 && (
            <SpotlightGroup heading={t.groups.commands}>
              {commands.map((command) => (
                <SpotlightItem key={command.id} value={command.id}>
                  <ActionGlyph />
                  <span className="min-w-0 flex-1 truncate">{command.label}</span>
                  {"space" in command && command.space && (
                    <SpaceGlyph space={command.space} size={14} />
                  )}
                  {"shortcut" in command && command.shortcut && (
                    <KbdGroup>
                      {command.shortcut.map((key) => (
                        <PlainKbd key={key}>{key}</PlainKbd>
                      ))}
                    </KbdGroup>
                  )}
                </SpotlightItem>
              ))}
            </SpotlightGroup>
          )}
          {results.length === 0 && commands.length === 0 && (
            <SpotlightEmpty>{t.empty(query.trim())}</SpotlightEmpty>
          )}
        </SpotlightList>
        <SpotlightFooter
          hints={
            <>
              <span className="hidden items-center gap-1.5 @sm:flex">
                <PlainKbd>Tab</PlainKbd>
                {t.footer.type}
              </span>
              <span className="hidden items-center gap-1.5 @xl:flex">
                <KbdGroup>
                  <PlainKbd>⌘</PlainKbd>
                  <PlainKbd>↵</PlainKbd>
                </KbdGroup>
                {t.footer.newTab}
              </span>
              <span className="hidden items-center gap-1.5 @xl:flex">
                <KbdGroup>
                  <PlainKbd>⌘</PlainKbd>
                  <PlainKbd>⌥</PlainKbd>
                  <PlainKbd>↵</PlainKbd>
                </KbdGroup>
                {t.footer.otherGroup}
              </span>
            </>
          }
          asideClassName="hidden @3xl:flex"
          aside={
            <>
              <KbdGroup>
                <PlainKbd>⇧</PlainKbd>
                <PlainKbd>⌘</PlainKbd>
                <PlainKbd>P</PlainKbd>
              </KbdGroup>
              {t.footer.commands}
              <KbdGroup className="ml-3">
                <PlainKbd>⌘</PlainKbd>
                <PlainKbd>P</PlainKbd>
              </KbdGroup>
              {t.footer.quickOpen}
            </>
          }
        />
      </SpotlightSurface>
    </div>
  );
}
