import {
  AREAS,
  DATA_AFFECTED,
  EMPTY_DRAFT,
  type IssueDraft,
  type IssueField,
  issueUrl,
  missingField,
} from "@nookly/shared/issue-draft";
import { IconAlertTriangle, IconCategory, IconDatabase } from "../../ui/generated/glass-icons.tsx";
import { useState } from "react";
import { Linking, Platform, View } from "react-native";
import { version } from "../../../package.json";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { FormSection } from "../../ui/kit/Form.tsx";
import { GroupedSection } from "../../ui/kit/GroupedSection.tsx";
import { IconBadge } from "../../ui/kit/IconBadge.tsx";
import { ListRow } from "../../ui/kit/ListRow.tsx";
import { useIsTablet } from "../../ui/pane.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { OptionList } from "../../ui/sheet/OptionList.tsx";
import { Sheet } from "../../ui/sheet/Sheet.tsx";
import { Text } from "../../ui/Text.tsx";
import { SPACE } from "../../ui/tokens.ts";

/// Settings, Report a Bug: the desktop's issue dialog, a title and the questions of the
/// GitHub issue forms. Continue opens the matching form on GitHub with every answer, the
/// version and the system filled in; the person reads it there and sends it themselves.
export function ReportPage() {
  const [draft, setDraft] = useState<IssueDraft>(EMPTY_DRAFT);
  const [asked, setAsked] = useState(false);
  const [choosing, setChoosing] = useState<"data" | "area" | null>(null);
  const tablet = useIsTablet();
  const bug = draft.kind === "bug";
  const set = <K extends keyof IssueDraft>(key: K, value: IssueDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const missing = asked ? missingField(draft) : null;
  const error = (field: IssueField) => (missing?.field === field ? missing.message : undefined);
  const os = Platform.OS === "ios" ? (tablet ? "iPadOS" : "iOS") : "Android";
  const proceed = () => {
    setAsked(true);
    if (missingField(draft)) return;
    void Linking.openURL(issueUrl(draft, { version, os, osVersion: `${os} ${Platform.Version}` }));
  };
  return (
    <Screen grouped>
      <View style={{ gap: SPACE.lg }}>
        <Segmented
          label="Kind"
          value={draft.kind}
          options={[
            { value: "bug", label: "Bug" },
            { value: "feature", label: "Idea" },
          ]}
          onChange={(kind) => set("kind", kind)}
        />
        <FormSection footer="Nothing is sent from here. You read it on GitHub and send it yourself.">
          <Field
            label="Title"
            required
            value={draft.title}
            onChangeText={(text) => set("title", text)}
            error={error("title")}
          />
          <Field
            label={bug ? "What happened" : "Problem"}
            required
            multiline
            value={draft.body}
            onChangeText={(text) => set("body", text)}
            error={error("body")}
          />
          {bug ? (
            <>
              <Field
                label="Steps to reproduce"
                required
                multiline
                value={draft.steps}
                onChangeText={(text) => set("steps", text)}
                error={error("steps")}
              />
              <GroupedSection margin={0}>
                <ListRow
                  badge={<IconBadge glyph={IconDatabase} tint="gray" />}
                  title="Was any of your data lost?"
                  detail={draft.dataAffected ?? "Choose"}
                  accessory="chevron"
                  onPress={() => setChoosing("data")}
                />
              </GroupedSection>
              {error("dataAffected") ? (
                <Text variant="small" tone="destructive" className="px-1">
                  {error("dataAffected")}
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <Field
                label="Your idea"
                required
                multiline
                value={draft.solution}
                onChangeText={(text) => set("solution", text)}
                error={error("solution")}
              />
              <Field
                label="Alternatives"
                multiline
                value={draft.alternatives}
                onChangeText={(text) => set("alternatives", text)}
              />
              <GroupedSection margin={0}>
                <ListRow
                  badge={<IconBadge glyph={IconCategory} tint="gray" />}
                  title="Area"
                  detail={draft.areas.length > 0 ? draft.areas.join(", ") : "None"}
                  accessory="chevron"
                  onPress={() => setChoosing("area")}
                />
              </GroupedSection>
            </>
          )}
          <Field
            label={bug ? "Screenshots, logs or other context" : "Additional context"}
            multiline
            value={draft.extra}
            onChangeText={(text) => set("extra", text)}
          />
        </FormSection>
        <Button
          label="Continue on GitHub"
          icon={<IconAlertTriangle size={18} />}
          onPress={proceed}
        />
      </View>
      <Sheet
        open={choosing === "data"}
        onOpenChange={(open) => !open && setChoosing(null)}
        title="Data lost"
        presentation="card"
      >
        <OptionList
          label="Was any of your data lost?"
          options={DATA_AFFECTED.map((value) => ({ id: value, label: value }))}
          value={draft.dataAffected}
          onChange={(value) => set("dataAffected", value)}
        />
      </Sheet>
      <Sheet
        open={choosing === "area"}
        onOpenChange={(open) => !open && setChoosing(null)}
        title="Area"
        presentation="card"
      >
        <OptionList
          label="Area"
          multiple
          options={AREAS.map((area) => ({ id: area, label: area }))}
          values={draft.areas}
          onToggle={(area, on) =>
            set("areas", on ? [...draft.areas, area] : draft.areas.filter((a) => a !== area))
          }
        />
      </Sheet>
    </Screen>
  );
}
