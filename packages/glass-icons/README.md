# @d_danieeel/glass-icons

Soft glass gummy icons for React: a solid shape with a pane of frosted glass over it. Plain SVG,
no dependencies, and no stylesheet unless the icons should move.

```bash
npm install @d_danieeel/glass-icons
```

```tsx
import { CalendarIcon, FolderIcon, GlassIconProvider } from "@d_danieeel/glass-icons";

<CalendarIcon size={20} />
<CalendarIcon size={64} theme="dark" tone="color" title="Calendar" />
<FolderIcon color="#3b82f6" />

<GlassIconProvider theme="dark" tone="color">
  <CalendarIcon />
</GlassIconProvider>
```

## Props

| Prop       | Default     | What it does                                                          |
| ---------- | ----------- | --------------------------------------------------------------------- |
| `size`     | `24`        | Width and height.                                                     |
| `theme`    | `"light"`   | The surface the glass sits on, `"light"` or `"dark"`.                 |
| `tone`     | `"neutral"` | `"neutral"` is grey, `"color"` is the icon's own colour.              |
| `color`    |             | A hex colour, or `currentColor` for the text colour around the icon.  |
| `strength` | `0.25`      | How pronounced the glass is, from 0 to 1.                             |
| `effects`  |             | The light effects. Default: from 24 pixels up.                        |
| `title`    |             | Names the icon for screen readers. Without it the icon is decoration. |

Every other SVG attribute is passed to the `<svg>`. `GlassIconProvider` sets `theme`, `tone`,
`strength` and `effects` for the icons inside it.

## Sizes

An icon is the same picture at every size. Its light effects (soft blur, shading and a bright
rim) are left out below 24 pixels, where they cannot be seen and cost paint time. Where a
stylesheet sets the size, say so with `effects={false}`. In `currentColor` the details are cut
through the glass, so they read on any surface.

## Motion

Every icon has a small cartoon motion of its own for hover: the lid of the trash flies open, the
bell swings, the bars of the chart spring up. Import the stylesheet once and turn it on around
the icons, for a whole app on `<html>`:

```tsx
import "@d_danieeel/glass-icons/motion.css";

<nav data-glass-motion="">
  <button>
    <TrashIcon />
  </button>
</nav>;
```

How exaggerated the bounce is comes from one number, `--glass-spring`: `0` moves stiffly, `1`
is the full cartoon and the default is `0.75`. Set it on `:root`, or on any element for the icons
inside it.

```css
:root {
  --glass-spring: 1;
}
```

An icon moves while it, or what it sits in, is hovered: a button, link, menu item, option, tab,
tree item, summary or `data-slot="badge"`. Mark any other row or card with `data-glass-group`.
A button of its own inside a hovered row waits for the pointer itself. Nothing moves without a
pointer that can hover, or for someone who asked their system for less motion.

### A motion for a new icon

`src/motion.css` is written from the tables in `motion/`, never by hand.

1. Name the parts that move on their own in the drawing: `moving("lid", [rect(…)])`. Every
   other part answers to its layer: `back`, `front` (the shine and what is cut out too), `mark`
   or `over`. A badge and the strike of a crossed out picture move by themselves.
2. Add the drawing to the table of its family in `motion/sets/`. Most of what an icon needs is
   in `motion/shared.ts` (`jelly`, `pop`, `hop`, `draw`, `lunge`, …); write its own keyframes
   with `performer` where the picture calls for it.
3. Run `bun run motion`, then `bun run test`. The tests fail for a drawing without a motion, a
   part that does not exist and a stylesheet that is out of date.

## Icons

`AlarmClockIcon`, `AppWindowIcon`, `AppleIcon`, `ArchiveIcon`, `ArrowAutofitWidthIcon`, `ArrowBackUpIcon`,
`ArrowBarToLeftIcon`, `ArrowBarToRightIcon`, `ArrowForwardUpIcon`, `ArrowLeftIcon`,
`ArrowLineDownIcon`, `ArrowLineLeftIcon`, `ArrowLineRightIcon`, `ArrowLineUpIcon`,
`ArrowRightIcon`, `ArrowUpRightIcon`, `ArrowsDiffIcon`, `ArrowsMaximizeIcon`,
`ArrowsMinimizeIcon`, `AtIcon`, `BackpackIcon`, `BanIcon`, `BeerIcon`, `BellIcon`, `BikeIcon`,
`BinaryTreeIcon`, `BoldIcon`, `BoltIcon`, `BookIcon`, `BookmarkIcon`, `BookmarkPlusIcon`,
`BoxIcon`, `BreadIcon`, `BriefcaseIcon`, `BulbIcon`, `CakeIcon`, `CalendarIcon`,
`CalendarBlankIcon`, `CalendarCheckIcon`, `CalendarClockIcon`, `CalendarDotIcon`,
`CalendarDueIcon`, `CalendarGridIcon`, `CalendarMonthIcon`, `CalendarOffIcon`,
`CalendarPlusIcon`, `CalendarStatsIcon`, `CalendarUserIcon`, `CalendarWeekIcon`,
`CalendarXIcon`, `CameraIcon`, `CardsIcon`, `CaretDownIcon`, `CaretRightIcon`, `CategoryIcon`,
`ChartIcon`, `CheckIcon`, `CheckSquareIcon`, `ChefHatIcon`, `ChevronDownIcon`,
`ChevronLeftIcon`, `ChevronRightIcon`, `ChevronUpIcon`, `ChipIcon`, `CircleAlertIcon`,
`CircleCheckIcon`, `CircleDashedIcon`, `CircleDotIcon`, `CircleInfoIcon`, `CircleOffIcon`,
`CircleXIcon`, `ClipboardIcon`, `ClipboardCheckIcon`, `ClipboardListIcon`, `ClockIcon`,
`ClockEditIcon`, `ClockPlusIcon`, `CloseIcon`, `CloudIcon`, `CloudCheckIcon`,
`CloudDownloadIcon`, `CloudOffIcon`, `CloudStormIcon`, `CloudUpIcon`, `CloudXIcon`, `CodeIcon`,
`CoffeeIcon`, `ColumnInsertLeftIcon`, `ColumnInsertRightIcon`, `ColumnRemoveIcon`,
`ColumnsIcon`, `CommandIcon`, `ConfettiIcon`, `CopyIcon`, `CopyPlusIcon`, `DashboardIcon`,
`DatabaseIcon`, `DesktopAlertIcon`, `DesktopIcon`, `DevicesIcon`, `DotIcon`, `DotsIcon`, `DotsVerticalIcon`,
`DownloadIcon`, `DrumstickIcon`, `EraserIcon`, `ExternalLinkIcon`, `EyeIcon`, `EyeOffIcon`,
`FeatherIcon`, `FileIcon`, `FileCodeIcon`, `FileDocxIcon`, `FileDownloadIcon`,
`FileExportIcon`, `FileImportIcon`, `FileOffIcon`, `FilePdfIcon`, `FilePlusIcon`,
`FileSearchIcon`, `FileSpreadsheetIcon`, `FileTextIcon`, `FileTimeIcon`, `FileUploadIcon`, `FileZipIcon`,
`FilterIcon`, `FilterOffIcon`, `FingerprintIcon`, `FishIcon`, `FlagIcon`, `FlameIcon`,
`FloppyIcon`, `FlowerIcon`, `FolderIcon`, `FolderOpenIcon`, `FolderPlusIcon`,
`FolderSearchIcon`, `FolderShareIcon`, `FootballIcon`, `FriedEggIcon`, `FunctionIcon`,
`GearIcon`, `GitCompareIcon`, `GraduationCapIcon`, `GridIcon`, `GridPlusIcon`,
`GripHorizontalIcon`, `GripVerticalIcon`, `HeadingIcon`, `Heading1Icon`, `Heading2Icon`,
`Heading3Icon`, `Heading4Icon`, `Heading5Icon`, `Heading6Icon`, `HeartIcon`, `HierarchyIcon`,
`HighlighterIcon`, `HistoryIcon`, `HomeIcon`, `HourglassIcon`, `InboxIcon`, `ItalicIcon`, `KanbanIcon`,
`KeyIcon`, `KeyboardIcon`, `LaptopIcon`, `LaptopOffIcon`, `LeafIcon`, `LetterCaseIcon`,
`LineChartIcon`, `LinkIcon`, `LinkPlusIcon`, `ListIcon`, `ListChecksIcon`, `ListDetailsIcon`,
`ListNumbersIcon`, `LoaderIcon`, `LockIcon`, `LockOpenIcon`, `LogoutIcon`, `MailIcon`, `MailAlertIcon`,
`MapPinIcon`, `MarkdownIcon`, `MathFractionIcon`, `MathSymbolsIcon`, `MaximizeIcon`,
`MegaphoneIcon`, `MenuIcon`, `MessagesIcon`, `MinusIcon`, `MobileIcon`, `MoonIcon`,
`MovieIcon`, `MusicIcon`, `NoteIcon`, `NotebookIcon`, `NumberIcon`, `OctagonAlertIcon`,
`PaletteIcon`, `PaperPlaneIcon`, `PaperclipIcon`, `PapersIcon`, `PauseIcon`, `PawIcon`, `PencilIcon`,
`PencilPlusIcon`, `PencilRulerIcon`, `PepperIcon`, `PhotoIcon`, `PigIcon`, `PinIcon`, `PinOffIcon`,
`PinOutlineIcon`, `PlaneIcon`, `PlantIcon`, `PlayIcon`, `PlugIcon`, `PlusIcon`, `PotIcon`,
`PresentationIcon`, `ProgressIcon`, `PuzzleIcon`, `QuoteIcon`, `RectangleIcon`,
`RectangleTallIcon`, `RefreshIcon`, `RegexIcon`, `RepeatIcon`, `RepeatOffIcon`, `ReplaceIcon`,
`RestoreIcon`, `RobotIcon`, `RocketIcon`, `RouteIcon`, `RowInsertBottomIcon`,
`RowInsertTopIcon`, `RowRemoveIcon`, `RowsIcon`, `SaladIcon`, `ScaleIcon`, `SchemaIcon`,
`ScissorsIcon`, `ScreenIcon`, `SearchIcon`, `SeedlingIcon`, `SelectAllIcon`, `SelectorIcon`,
`SeparatorIcon`, `ServerIcon`, `ShareIcon`, `SheetStackIcon`, `ShieldCheckIcon`,
`ShieldLockIcon`, `SidebarLeftIcon`, `SidebarLeftCollapseIcon`, `SidebarLeftExpandIcon`,
`SidebarRightIcon`, `SidebarRightCollapseIcon`, `SidebarRightExpandIcon`, `SlidersIcon`,
`SmileIcon`, `SnowflakeIcon`, `SoupIcon`, `SparklesIcon`, `SpellcheckIcon`, `SquareCheckIcon`,
`StackIcon`, `StarIcon`, `StarFilledIcon`, `StarOffIcon`, `SteakIcon`, `StickyNoteIcon`,
`StrikethroughIcon`, `SubtaskIcon`, `SumIcon`, `SunIcon`, `SwatchIcon`, `TableIcon`,
`TableOffIcon`, `TableRowIcon`, `TabletIcon`, `TagIcon`, `TagOffIcon`, `TargetIcon`,
`TargetArrowIcon`, `TerminalIcon`, `TextSizeIcon`, `TimelineIcon`, `TopologyIcon`,
`TransformIcon`, `TrashIcon`, `TrashXIcon`, `TrophyIcon`, `UnlinkIcon`, `UploadIcon`,
`UserIcon`, `UserCircleIcon`, `UserMinusIcon`, `UsersIcon`, `WandIcon`, `WarningIcon`,
`WifiIcon`, `WifiOffIcon`, `WorldIcon`, `WritingIcon`, `ZoomInIcon`, `ZoomOutIcon`.

## Publishing

```bash
bun run build
cd dist
npm publish
```

The package in this folder is marked private, so only the built `dist/` can be published.

## License

[MIT](LICENSE).
