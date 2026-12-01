import { IconArrowLeft, IconBook2, IconCheck, IconFile, IconSchool } from "#/components/icons.tsx";
import { type ReactNode, useState } from "react";
import { Button } from "@nookly/ui/components/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@nookly/ui/components/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@nookly/ui/components/dialog";
import { MoodleIcon } from "@nookly/ui/components/moodle-icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { cn } from "@nookly/ui/lib/utils";
import { originOf } from "@nookly/shared/moodle/import";
import type { MoodleCourse, MoodleFile, MoodleSection } from "#/lib/api/moodle.ts";
import type { Entity } from "#/lib/api/types.ts";
import { accentInsensitiveFilter } from "#/lib/command-filter.ts";
import { ConnectMoodle } from "./ConnectMoodle.tsx";
import { moduleFiles, sectionHasContent, sectionTitle } from "./CourseContents.tsx";
import { sortCourses } from "./CoursesPage.tsx";
import { fileFacts } from "./moodle-format.ts";
import { fileLook } from "./moodle-icons.tsx";
import { useMoodleContents, useMoodleCourses, useMoodleStatus } from "./moodle-queries.ts";
import { SAMPLE_COURSES, SAMPLE_SECTIONS } from "./moodle-samples.ts";
import { ImportForm, useImportFile, useImportedFiles } from "./MoodleImport.tsx";
import { MoodleData, MoodleEmpty } from "./MoodleStates.tsx";

/// A file of a course that can be brought into Nookly, with what naming and labelling it needs.
interface CourseFile {
  file: MoodleFile;
  /// What the course calls it: the item's name when the item is this one file.
  title: string;
  sectionName: string;
  itemName?: string;
}

/// The files of a course by section, as its Contents page shows them. Links are not files, and
/// a Moodle page's files are its own text.
function filesBySection(sections: MoodleSection[]) {
  return sections
    .filter(sectionHasContent)
    .map((section, index) => {
      const sectionName = sectionTitle(section, index);
      const files = section.modules
        .filter((module) => module.modName !== "page")
        .flatMap((module) => {
          const all = moduleFiles(module);
          const single = all.length === 1 && module.modName !== "folder";
          return all
            .filter((file) => file.kind !== "url")
            .map((file): CourseFile => ({
              file,
              title: single ? module.name : file.fileName,
              sectionName,
              itemName: single ? module.name : undefined,
            }));
        });
      return { id: section.id, sectionName, files };
    })
    .filter((section) => section.files.length > 0);
}

/// "From Moodle" on an empty file block: picks a file of a Moodle course, brings it into the
/// Space through the same dialog as on the Moodle page, and hands the File over. A file that is
/// in the Space already is handed over as it is. Nothing is offered before Moodle was
/// connected.
export function MoodleFilePicker({
  spaceId,
  onPick,
}: {
  spaceId: string;
  onPick: (file: Entity) => void;
}) {
  const { data: status } = useMoodleStatus();
  const [open, setOpen] = useState(false);
  if (!status || (!status.connected && !status.needsReconnect)) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 gap-1.5">
          <MoodleIcon className="size-3.5" />
          From Moodle
        </Button>
      </DialogTrigger>
      {/* One column that can shrink: a long file name truncates, it doesn't stretch the dialog. */}
      <DialogContent className="max-h-[85vh] max-w-lg grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a file from Moodle</DialogTitle>
          <DialogDescription>
            Pick a file of one of your courses to bring it into your Space.
          </DialogDescription>
        </DialogHeader>
        {status.connected ? (
          <Steps
            spaceId={spaceId}
            onPick={(file) => {
              setOpen(false);
              onPick(file);
            }}
          />
        ) : (
          <ConnectMoodle reconnect siteUrl={status.siteUrl} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/// The course, then one of its files, then its name and labels.
function Steps({ spaceId, onPick }: { spaceId: string; onPick: (file: Entity) => void }) {
  const [course, setCourse] = useState<MoodleCourse | null>(null);
  const [picked, setPicked] = useState<CourseFile | null>(null);
  if (!course) return <CourseList onSelect={setCourse} />;
  if (!picked) {
    return (
      <FileList
        spaceId={spaceId}
        course={course}
        onBack={() => setCourse(null)}
        onSelect={setPicked}
        onPick={onPick}
      />
    );
  }
  return (
    <ImportStep
      spaceId={spaceId}
      courseId={course.id}
      picked={picked}
      onBack={() => setPicked(null)}
      onPick={onPick}
    />
  );
}

/// A searchable list that fills the dialog, with the search focused so typing starts at once.
function Search({
  placeholder,
  onEmptyBackspace,
  children,
}: {
  placeholder: string;
  /// Backspace in an empty search goes one step back, like removing a chip.
  onEmptyBackspace?: () => void;
  children: ReactNode;
}) {
  const [search, setSearch] = useState("");
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <Command filter={accentInsensitiveFilter}>
        <CommandInput
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the user opened the picker to find something, so typing starts the search
          autoFocus
          value={search}
          onValueChange={setSearch}
          placeholder={placeholder}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && search === "") onEmptyBackspace?.();
          }}
        />
        <CommandList className="max-h-80">
          <CommandEmpty>No matches.</CommandEmpty>
          {children}
        </CommandList>
      </Command>
    </div>
  );
}

function CourseList({ onSelect }: { onSelect: (course: MoodleCourse) => void }) {
  const query = useMoodleCourses();
  return (
    <MoodleData
      query={query}
      sample={SAMPLE_COURSES}
      label="Loading your courses"
      empty={(courses) =>
        sortCourses(courses).length === 0 ? (
          <MoodleEmpty
            icon={IconSchool}
            title="No courses on Moodle"
            description="Courses you are enrolled in show up here."
          />
        ) : null
      }
    >
      {(courses) => (
        <Search placeholder="Search courses">
          {sortCourses(courses).map((course) => (
            <CommandItem
              key={course.id}
              value={String(course.id)}
              keywords={[course.fullName, course.shortName]}
              onSelect={() => onSelect(course)}
              className="gap-3 py-2"
            >
              <IconSchool aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{course.fullName || course.shortName}</span>
              {course.fullName && course.shortName && (
                <span className="shrink-0 text-xs text-muted-foreground">{course.shortName}</span>
              )}
            </CommandItem>
          ))}
        </Search>
      )}
    </MoodleData>
  );
}

function FileList({
  spaceId,
  course,
  onBack,
  onSelect,
  onPick,
}: {
  spaceId: string;
  course: MoodleCourse;
  onBack: () => void;
  onSelect: (file: CourseFile) => void;
  onPick: (file: Entity) => void;
}) {
  const query = useMoodleContents(course.id);
  const imported = useImportedFiles(spaceId);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="iconSm" aria-label="Back to Courses" onClick={onBack}>
              <IconArrowLeft size={14} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Back to Courses</TooltipContent>
        </Tooltip>
        <IconBook2 size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        <span className="truncate text-sm font-medium">{course.fullName || course.shortName}</span>
      </div>
      <MoodleData
        query={query}
        sample={SAMPLE_SECTIONS}
        label="Loading the course files"
        empty={(sections) =>
          filesBySection(sections).length === 0 ? (
            <MoodleEmpty
              icon={IconFile}
              title="No files in this course"
              description="Files your teachers add show up here."
            />
          ) : null
        }
      >
        {(sections) => (
          <Search placeholder="Search files" onEmptyBackspace={onBack}>
            {filesBySection(sections).map((section) => (
              <CommandGroup key={section.id} heading={section.sectionName}>
                {section.files.map((entry) => {
                  const existing = imported.get(originOf(entry.file));
                  const look = fileLook(entry.file.kind, entry.file.fileName);
                  const Glyph = look.icon;
                  return (
                    <CommandItem
                      key={`${section.id}${entry.file.fileUrl}`}
                      value={`${section.id} ${entry.file.fileUrl}`}
                      keywords={[entry.title, entry.file.fileName, section.sectionName]}
                      onSelect={() => (existing ? onPick(existing.entity) : onSelect(entry))}
                      className="gap-3"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg",
                          look.tone,
                        )}
                      >
                        <Glyph className="text-current!" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{entry.title}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {fileFacts(entry.file, entry.title).join(" · ")}
                        </span>
                      </span>
                      {existing && (
                        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                          <IconCheck aria-hidden="true" />
                          In Nookly
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </Search>
        )}
      </MoodleData>
    </div>
  );
}

function ImportStep({
  spaceId,
  courseId,
  picked,
  onBack,
  onPick,
}: {
  spaceId: string;
  courseId: number;
  picked: CourseFile;
  onBack: () => void;
  onPick: (file: Entity) => void;
}) {
  const state = useImportFile(picked.file, spaceId, {
    courseId,
    sectionName: picked.sectionName,
    itemName: picked.itemName,
  });
  return (
    <ImportForm
      state={state}
      spaceId={spaceId}
      close={onBack}
      onImported={(file) => onPick(file.entity)}
    />
  );
}
