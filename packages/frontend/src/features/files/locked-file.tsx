import { IconLock, IconLockOpen } from "#/components/icons.tsx";
import { useState } from "react";
import {
  type ActionStatus,
  FieldError,
  StatusButtonContent,
} from "#/components/action-feedback.tsx";
import { PasswordInput } from "#/components/password-input.tsx";
import { Button } from "@nookly/ui/components/button";

/// What a File with a password shows instead of its contents. The password is handed on
/// and kept nowhere.
export function LockedFile({
  onSubmit,
  error,
  status = "idle",
}: {
  onSubmit: (password: string) => void;
  /// Why the last password did not open the file.
  error?: string | null;
  status?: ActionStatus;
}) {
  const [password, setPassword] = useState("");
  return (
    <div className="flex size-full items-center justify-center p-4">
      <form
        className="flex w-80 max-w-full flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (password && status !== "pending") onSubmit(password);
        }}
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex size-10 items-center justify-center rounded-lg bg-caution/15 text-caution">
            <IconLock size={20} aria-hidden />
          </span>
          <p className="text-sm font-medium">This file has a password</p>
          <p className="text-xs text-muted-foreground">
            Nookly never saves it. The text of the file then becomes searchable and syncs like your
            other files.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <PasswordInput
            aria-label="Password"
            placeholder="Password"
            autoComplete="off"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <FieldError message={error} />
        </div>
        <Button type="submit" className="gap-1.5">
          <StatusButtonContent
            status={status}
            icon={<IconLockOpen />}
            label="Unlock"
            errorLabel="Unlock"
          />
        </Button>
      </form>
    </div>
  );
}
