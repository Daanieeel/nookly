import { useAnki } from "../anki/context.tsx";
import { importApkg, previewApkg, type ImportProgress } from "../anki/import.ts";
import type { ByteSource } from "../anki/zip.ts";
import { useDeviceWord } from "../ui/device-word.ts";
import { type ImportPreview, importNooklyFile, previewNooklyFile } from "@nookly/shared/data";
import { useMutation } from "@tanstack/react-query";
import { FormSection } from "../ui/kit/Form.tsx";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useLocalWrite } from "../data/context.tsx";
import { Button, statusOf } from "../ui/Button.tsx";
import { useFilePicker } from "../ui/file-picker.tsx";
import { Section } from "../ui/Row.tsx";
import { Screen } from "../ui/Screen.tsx";
import { useCloseSheet } from "../ui/sheet/route.tsx";
import { Text } from "../ui/Text.tsx";
import { useTargetSpace } from "./NewScreens.tsx";
import { SpacePicker } from "./SpacePicker.tsx";
import { CoursePicker } from "./StudyPickers.tsx";
import { storeBase64 } from "../data/files.ts";

/// What an import would make, as the desktop's import dialog lists it.
function PreviewCard({ preview }: { preview: ImportPreview }) {
  const device = useDeviceWord();
  return (
    <Section title="This file holds">
      <View className="gap-1 p-4">
        <Text variant="heading">{preview.title || "Untitled"}</Text>
        {preview.facts.map((fact) => (
          <Text key={fact} tone="muted">
            {fact}
          </Text>
        ))}
        <Text tone="muted">
          {preview.count} {preview.countLabel}
          {preview.count === 1 ? "" : "s"}
        </Text>
        {preview.items.slice(0, 5).map((item, index) => (
          <Text
            // Lines of a file, in order, can repeat.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            variant="small"
            tone="muted"
            numberOfLines={1}
          >
            {item.label}: {item.text}
          </Text>
        ))}
        {preview.converted > 0 ? (
          <Text variant="small" tone="caution">
            {preview.converted} {preview.converted === 1 ? "part arrives" : "parts arrive"} as plain
            text, since this {device} has no editor for {preview.converted === 1 ? "it" : "them"}.
          </Text>
        ) : null}
      </View>
    </Section>
  );
}

/// What was chosen: a Nookly file (its text), or an Anki package (read when it is imported).
type Chosen = { kind: "nookly"; text: string } | { kind: "anki"; name: string; source: ByteSource };

const isAnkiPackage = (name: string) => /\.apkg$/i.test(name);

/// Bring in a page, a task, a deck or an assignment from a Nookly file (saved on the
/// desktop or another phone), or a deck from an Anki package: choose the file, check what it
/// holds, then import it as a new item in a Space.
export function ImportScreen({ spaceId }: { spaceId?: string }) {
  const router = useRouter();
  const close = useCloseSheet();
  const picker = useFilePicker();
  const anki = useAnki();
  const [space, setSpace] = useTargetSpace(spaceId);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const read = useMutation({
    mutationFn: async () => {
      const picked = await picker.pick(["*/*"]);
      if (picked === null) return null;
      // Read before it is kept, so a file that is no good never shows as chosen.
      if (isAnkiPackage(picked.name)) {
        const source = picked.source();
        const preview = await previewApkg(source, picked.name, anki.sqlite);
        return { chosen: { kind: "anki", name: picked.name, source } satisfies Chosen, preview };
      }
      const text = await picked.text();
      return {
        chosen: { kind: "nookly", text } satisfies Chosen,
        preview: previewNooklyFile(text),
      };
    },
    onSuccess: (read) => {
      if (read) {
        setChosen(read.chosen);
        setCourse(null);
        setProgress(null);
      }
    },
  });
  const make = useLocalWrite((db, _: undefined) => {
    if (!space || chosen === null) throw new Error("Choose a file first.");
    if (chosen.kind === "anki") {
      return importApkg(
        db,
        space,
        chosen.source,
        chosen.name,
        anki.sqlite,
        anki.place,
        setProgress,
      );
    }
    // The Files a version 2 file carries are kept here, like picked ones.
    return importNooklyFile(db, space, chosen.text, course, { storeFile: storeBase64 });
  });
  const preview = read.data?.preview ?? null;
  const needsCourse = preview?.parentType === "course";
  return (
    <Screen>
      <FormSection>
        {spaceId ? null : <SpacePicker value={space} onChange={setSpace} />}
      </FormSection>
      <Button
        label="Choose File"
        variant="secondary"
        status={statusOf(read)}
        errorLabel="Couldn't read it"
        onPress={() => read.mutate()}
      />
      {read.error ? <Text tone="destructive">{read.error.message}</Text> : null}
      {preview ? <PreviewCard preview={preview} /> : null}
      {preview && needsCourse && space ? (
        <View className="gap-2">
          <Text variant="label" tone="muted">
            Goes in the course
          </Text>
          <CoursePicker spaceId={space} value={course} onChange={setCourse} />
        </View>
      ) : null}
      {make.error ? <Text tone="destructive">{make.error.message}</Text> : null}
      {make.isPending && progress && progress.total > 0 ? (
        <Text variant="small" tone="muted">
          Adding file {progress.done} of {progress.total}
        </Text>
      ) : null}
      {preview ? (
        <Button
          label="Import"
          disabled={!space || (needsCourse && !course)}
          status={statusOf(make)}
          errorLabel="Couldn't import it"
          onPress={() =>
            make.mutate(undefined, { onSuccess: (id) => close(() => router.push(`/entity/${id}`)) })
          }
        />
      ) : null}
    </Screen>
  );
}
