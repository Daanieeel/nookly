import { IconLock, IconLockOpen } from "./generated/glass-icons.tsx";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "./Button.tsx";
import { Field } from "./Field.tsx";
import { FieldIcon } from "./FieldIcon.tsx";
import { Sheet } from "./sheet/Sheet.tsx";
import { Text } from "./Text.tsx";
import { useTheme } from "./theme.ts";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /// Tries the password: false when it does not open the file.
  onSubmit: (password: string) => Promise<boolean>;
}

/// Asks for the password of a locked file. It is handed on and kept nowhere.
export function PasswordSheet({ open, onOpenChange, onSubmit }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Password">
      <PasswordForm onSubmit={onSubmit} onOpened={() => onOpenChange(false)} />
    </Sheet>
  );
}

/// What was typed lives only as long as the sheet is open.
function PasswordForm({
  onSubmit,
  onOpened,
}: {
  onSubmit: Props["onSubmit"];
  onOpened: () => void;
}) {
  const theme = useTheme();
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "pending" | "wrong">("idle");
  const submit = async () => {
    if (!password || state === "pending") return;
    setState("pending");
    if (await onSubmit(password).catch(() => false)) onOpened();
    else setState("wrong");
  };
  return (
    <View className="gap-4">
      <Field
        label="Password"
        placeholder="Password"
        icon={<FieldIcon icon={IconLock} />}
        secureTextEntry
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        textContentType="none"
        returnKeyType="done"
        value={password}
        onChangeText={(next) => {
          setPassword(next);
          setState("idle");
        }}
        onSubmitEditing={() => void submit()}
        error={state === "wrong" ? "Wrong password" : undefined}
      />
      <Text variant="small" tone="muted">
        Nookly never saves it. The text of the file then becomes searchable and syncs like your
        other files.
      </Text>
      <Button
        label="Unlock"
        iconEnd={<IconLockOpen size={16} color={theme.colors.primaryForeground} />}
        status={state === "pending" ? "pending" : "idle"}
        disabled={!password}
        onPress={() => void submit()}
      />
    </View>
  );
}
