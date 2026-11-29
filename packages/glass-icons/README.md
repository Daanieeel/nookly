# @d_danieeel/glass-icons

Soft glass gummy icons for React: a solid shape with a pane of frosted glass over it. Plain SVG,
no stylesheet and no dependencies.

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

| Prop       | Default     | What it does                                                           |
| ---------- | ----------- | ---------------------------------------------------------------------- |
| `size`     | `24`        | Width and height.                                                      |
| `variant`  | `"auto"`    | `"glass"`, `"flat"`, or `"auto"`: glass from 18 pixels up, flat below. |
| `theme`    | `"light"`   | The surface the glass sits on, `"light"` or `"dark"`.                  |
| `tone`     | `"neutral"` | `"neutral"` is grey, `"color"` is the icon's own colour.               |
| `color`    |             | Any colour for flat icons. Glass takes hex or `currentColor`.          |
| `strength` | `0.25`      | How pronounced the glass is, from 0 to 1.                              |
| `title`    |             | Names the icon for screen readers. Without it the icon is decoration.  |

Every other SVG attribute is passed to the `<svg>`. `GlassIconProvider` sets `theme`, `tone` and
`strength` for the icons inside it.

## Small sizes

Glass cannot be told apart below 18 pixels, so an icon is drawn flat there: one colour (the text
colour unless told otherwise), its details cut out and its back shape faint behind it. A `size`
that is not a number, such as `1.5em`, counts as large. Set `variant="flat"` when a stylesheet
sets the size. A few icons, such as the
stack, draw a simpler picture when flat.

## Icons

`AppWindowIcon`, `AppleIcon`, `ArchiveIcon`, `ArrowAutofitWidthIcon`, `ArrowBackUpIcon`,
`ArrowBarToLeftIcon`, `ArrowBarToRightIcon`, `ArrowForwardUpIcon`, `ArrowLeftIcon`,
`ArrowLineDownIcon`, `ArrowLineLeftIcon`, `ArrowLineRightIcon`, `ArrowLineUpIcon`,
`ArrowRightIcon`, `ArrowUpRightIcon`, `ArrowsDiffIcon`, `ArrowsMaximizeIcon`,
`ArrowsMinimizeIcon`, `AtIcon`, `BanIcon`, `BeerIcon`, `BellIcon`, `BikeIcon`,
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
`FileSearchIcon`, `FileSpreadsheetIcon`, `FileTextIcon`, `FileUploadIcon`, `FileZipIcon`,
`FilterIcon`, `FilterOffIcon`, `FingerprintIcon`, `FishIcon`, `FlagIcon`, `FlameIcon`,
`FloppyIcon`, `FlowerIcon`, `FolderIcon`, `FolderOpenIcon`, `FolderPlusIcon`,
`FolderSearchIcon`, `FolderShareIcon`, `FootballIcon`, `FriedEggIcon`, `FunctionIcon`,
`GearIcon`, `GitCompareIcon`, `GraduationCapIcon`, `GridIcon`, `GridPlusIcon`,
`GripHorizontalIcon`, `GripVerticalIcon`, `HeadingIcon`, `Heading1Icon`, `Heading2Icon`,
`Heading3Icon`, `Heading4Icon`, `Heading5Icon`, `Heading6Icon`, `HeartIcon`, `HierarchyIcon`,
`HighlighterIcon`, `HistoryIcon`, `HomeIcon`, `InboxIcon`, `ItalicIcon`, `KanbanIcon`,
`KeyIcon`, `KeyboardIcon`, `LaptopIcon`, `LaptopOffIcon`, `LeafIcon`, `LetterCaseIcon`,
`LineChartIcon`, `LinkIcon`, `LinkPlusIcon`, `ListIcon`, `ListChecksIcon`, `ListDetailsIcon`,
`ListNumbersIcon`, `LoaderIcon`, `LockIcon`, `LockOpenIcon`, `LogoutIcon`, `MailIcon`, `MailAlertIcon`,
`MapPinIcon`, `MarkdownIcon`, `MathFractionIcon`, `MathSymbolsIcon`, `MaximizeIcon`,
`MegaphoneIcon`, `MenuIcon`, `MessagesIcon`, `MinusIcon`, `MobileIcon`, `MoonIcon`,
`MovieIcon`, `MusicIcon`, `NoteIcon`, `NotebookIcon`, `NumberIcon`, `OctagonAlertIcon`,
`PaletteIcon`, `PaperclipIcon`, `PapersIcon`, `PauseIcon`, `PawIcon`, `PencilIcon`,
`PencilPlusIcon`, `PepperIcon`, `PhotoIcon`, `PigIcon`, `PinIcon`, `PinOffIcon`,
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
