import { fileWithOrigin, getEntity } from "@nookly/shared/data";
import { originOf } from "@nookly/shared/moodle/import";
import { IconArrowLeft, IconBook2, IconSchool } from "../ui/generated/glass-icons.tsx";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { mentionRows } from "../editor/block-bridge.ts";
import { useDb } from "../data/context.tsx";
import { keys } from "../data/keys.ts";
import type { MoodleCourse, MoodleSection, RemoteFile } from "../moodle/api.ts";
import { fileFacts, fileLook, splitCourses } from "../moodle/format.ts";
import { useMoodleContents, useMoodleCourses, useMoodleDownload } from "../moodle/queries.ts";
import { EmptyState, LoadingState } from "../ui/kit/States.tsx";
import { RoundButton } from "../ui/sheet/Floating.tsx";
import { type Option, OptionList } from "../ui/sheet/OptionList.tsx";
import { Sheet, SheetHeader } from "../ui/sheet/Sheet.tsx";
import { Text } from "../ui/Text.tsx";
import { useTheme } from "../ui/theme.ts";
import { MIN_TOUCH } from "../ui/touch.ts";
import { SPACE } from "../ui/tokens.ts";
import { type FileContext, ImportForm } from "./MoodleFile.tsx";
import { CourseArt, MoodleData } from "./MoodleParts.tsx";

/// "From Moodle" on a File block, as the desktop's `MoodleFilePicker`: a course, one of its
/// files, then the same import form as on the file's own page. A file imported before is
/// handed over as it is.
export function MoodleFileSheet({
  open,
  spaceId,
  onPick,
  onClose,
}: {
  open: boolean;
  spaceId: string;
  /// The rows of the block: a mention of the File.
  onPick: (rows: string) => void;
  /// Closed without a file.
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Add from Moodle"
      size="large"
    >
      <Steps spaceId={spaceId} onPick={onPick} />
    </Sheet>
  );
}

function Steps({ spaceId, onPick }: { spaceId: string; onPick: (rows: string) => void }) {
  const [course, setCourse] = useState<MoodleCourse | null>(null);
  const [picked, setPicked] = useState<FileContext | null>(null);
  if (!course) return <CourseList onSelect={setCourse} />;
  if (!picked) {
    return (
      <>
        <BackHeader
          label="Back to Courses"
          title={course.fullname}
          onBack={() => setCourse(null)}
        />
        <FileList course={course} onSelect={setPicked} onPick={onPick} />
      </>
    );
  }
  return (
    <ImportStep
      spaceId={spaceId}
      course={course}
      context={picked}
      onBack={() => setPicked(null)}
      onPick={onPick}
    />
  );
}

/// The title row of a step: back, and what the step shows.
function BackHeader({
  label,
  title,
  onBack,
}: {
  label: string;
  title: string;
  onBack: () => void;
}) {
  const theme = useTheme();
  return (
    <SheetHeader>
      <View className="flex-row items-center gap-2 px-4 pt-2" style={{ paddingBottom: SPACE.md }}>
        <RoundButton label={label} onPress={onBack}>
          <IconArrowLeft size={22} color={theme.colors.foreground} />
        </RoundButton>
        <Text
          numberOfLines={1}
          accessibilityRole="header"
          className="flex-1 text-center font-semibold"
        >
          {title}
        </Text>
        <View style={{ width: MIN_TOUCH }} />
      </View>
    </SheetHeader>
  );
}

function CourseList({ onSelect }: { onSelect: (course: MoodleCourse) => void }) {
  const courses = useMoodleCourses();
  return (
    <MoodleData
      query={courses}
      label="Loading your courses"
      empty={(all) =>
        all.every((c) => c.hidden) ? (
          <EmptyState
            glyph={IconSchool}
            title="No courses on Moodle"
            message="Courses you are enrolled in show up here."
          />
        ) : null
      }
    >
      {(all) => {
        const { current, past } = splitCourses(all);
        const option = (section: string) => (course: MoodleCourse) => ({
          id: String(course.id),
          label: course.fullname,
          subtitle: course.shortname,
          icon: <CourseArt course={course} size={24} />,
          section,
        });
        return (
          <OptionList
            label="Courses"
            search
            value={null}
            options={[...current.map(option("Now")), ...past.map(option("Past courses"))]}
            onChange={(id) => {
              const course = all.find((c) => String(c.id) === id);
              if (course) onSelect(course);
            }}
            // The sheet goes on to the course's files.
            afterPick={() => {}}
          />
        );
      }}
    </MoodleData>
  );
}

const originFor = (file: RemoteFile) =>
  originOf({ fileName: file.filename, fileUrl: file.fileurl });

/// The files of a course by section, as its Contents page shows them. Links are not files, and
/// a Moodle page's files are its own text.
function courseFiles(sections: MoodleSection[]): (FileContext & { section: string })[] {
  return sections.flatMap((section, index) => {
    const name = section.name || (index === 0 ? "General" : `Section ${index + 1}`);
    return section.modules
      .filter((module) => module.modname !== "page")
      .flatMap((module) => {
        const files = module.contents.filter((f) => f.type === "file" && f.fileurl);
        const single = files.length === 1 && module.modname !== "folder";
        return files.map((file) => ({
          file,
          title: single ? module.name : file.filename,
          sectionName: section.name,
          itemName: single ? module.name : undefined,
          section: name,
        }));
      });
  });
}

function FileList({
  course,
  onSelect,
  onPick,
}: {
  course: MoodleCourse;
  onSelect: (context: FileContext) => void;
  onPick: (rows: string) => void;
}) {
  const contents = useMoodleContents(course.id);
  return (
    <MoodleData
      query={contents}
      label="Loading the course files"
      empty={(sections) =>
        courseFiles(sections).length === 0 ? (
          <EmptyState
            glyph={IconBook2}
            title="No files in this course"
            message="Files your teachers add show up here."
          />
        ) : null
      }
    >
      {(sections) => (
        <FileOptions files={courseFiles(sections)} onSelect={onSelect} onPick={onPick} />
      )}
    </MoodleData>
  );
}

function FileOptions({
  files,
  onSelect,
  onPick,
}: {
  files: ReturnType<typeof courseFiles>;
  onSelect: (context: FileContext) => void;
  onPick: (rows: string) => void;
}) {
  const db = useDb();
  // The File already imported from each, if there is one.
  const imported = useQueries({
    queries: files.map(({ file }) => ({
      queryKey: keys.fileWithOrigin(originFor(file)),
      queryFn: () => fileWithOrigin(db, originFor(file)),
    })),
  });
  const options: Option[] = files.map((entry, index) => {
    const look = fileLook(entry.file);
    return {
      id: String(index),
      label: entry.title,
      subtitle: fileFacts(entry.file, entry.title),
      detail: imported[index]?.data ? "In Nookly" : undefined,
      glyph: look.glyph,
      tint: look.tint,
      keywords: [entry.file.filename, entry.section],
      section: entry.section,
    };
  });
  const pick = async (id: string) => {
    const entry = files[Number(id)];
    if (!entry) return;
    const existing = await fileWithOrigin(db, originFor(entry.file));
    if (!existing) return onSelect(entry);
    const entity = await getEntity(db, existing);
    onPick(mentionRows(entity?.title ?? entry.title, existing));
  };
  return (
    <OptionList
      label="Files"
      search
      value={null}
      options={options}
      onChange={(id) => void pick(id)}
      // The sheet goes on to the import, or the block takes the file and closes it.
      afterPick={() => {}}
    />
  );
}

/// The file on its way to the phone, then its name, labels and course.
function ImportStep({
  spaceId,
  course,
  context,
  onBack,
  onPick,
}: {
  spaceId: string;
  course: MoodleCourse;
  context: FileContext;
  onBack: () => void;
  onPick: (rows: string) => void;
}) {
  const download = useMoodleDownload(context.file);
  if (download.data) {
    return (
      <ImportForm
        spaceId={spaceId}
        context={context}
        course={course}
        localUri={download.data}
        onDone={(id, title) => onPick(mentionRows(title, id))}
      />
    );
  }
  return (
    <>
      <BackHeader label="Back to Files" title={context.title} onBack={onBack} />
      {download.error ? (
        <EmptyState
          title="Nookly couldn't get this file"
          message={download.error.message}
          action={{ label: "Try Again", onPress: () => void download.refetch() }}
        />
      ) : (
        <LoadingState label="Getting the file from Moodle" />
      )}
    </>
  );
}
