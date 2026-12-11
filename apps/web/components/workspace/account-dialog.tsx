"use client";

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  changeUserPassword,
  getGetApiAuthGetSessionQueryKey,
  updateUserProfile,
  useGetApiAuthGetSession,
  type User,
} from "@repo/ui-clients";
import { KeyRoundIcon, UserIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/use-auth-store";

function AccountDialogBody({
  user,
  onClose,
}: {
  user: User | null | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);

  const [name, setName] = useState(user?.name ?? "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProfileError("Display name cannot be empty.");
      return;
    }
    setProfileError(null);
    setProfileSaving(true);
    try {
      await updateUserProfile({ name: trimmed });
      if (user) {
        setAuth({ user: { ...user, name: trimmed } });
      }
      await queryClient.invalidateQueries({ queryKey: getGetApiAuthGetSessionQueryKey() });
      toast.add({
        title: "Profile updated",
        description: "Your display name has been saved.",
        type: "success",
      });
    } catch (cause) {
      setProfileError(apiErrorMessage(cause, "Could not update your profile."));
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("Choose a password different from your current one.");
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await changeUserPassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: revokeOthers,
      });
      if (res.user) {
        setAuth({ user: res.user, token: res.token ?? undefined });
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await queryClient.invalidateQueries({ queryKey: getGetApiAuthGetSessionQueryKey() });
      toast.add({
        title: "Password updated",
        description: revokeOthers
          ? "Your password was changed and other sessions were signed out."
          : "Your password was changed.",
        type: "success",
      });
    } catch (cause) {
      setPasswordError(apiErrorMessage(cause, "Could not change your password."));
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <Tabs defaultValue="profile" className="flex flex-col gap-4">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="profile">
          <UserIcon />
          Profile
        </TabsTrigger>
        <TabsTrigger value="password">
          <KeyRoundIcon />
          Password
        </TabsTrigger>
      </TabsList>

      <TabsContent value="profile">
        <form onSubmit={handleSaveProfile}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="account-email">Email</FieldLabel>
              <Input id="account-email" value={user?.email ?? ""} disabled readOnly />
              <FieldDescription>Your account email cannot be changed.</FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="account-name">Display name</FieldLabel>
              <Input
                id="account-name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={1}
                maxLength={100}
                required
              />
            </Field>

            {profileError ? (
              <Alert variant="destructive">
                <AlertTitle>Update failed</AlertTitle>
                <AlertDescription>{profileError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button type="submit" disabled={profileSaving}>
                {profileSaving ? <Spinner data-icon="inline-start" /> : null}
                Save name
              </Button>
            </div>
          </FieldGroup>
        </form>
      </TabsContent>

      <TabsContent value="password">
        <form onSubmit={handleChangePassword}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="current-password">Current password</FieldLabel>
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                maxLength={128}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="new-password">New password</FieldLabel>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                minLength={8}
                maxLength={128}
              />
              <FieldDescription>Must be 8–128 characters.</FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                minLength={8}
                maxLength={128}
              />
            </Field>

            <Field orientation="horizontal" className="items-center">
              <Checkbox
                id="revoke-sessions"
                checked={revokeOthers}
                onCheckedChange={(checked) => setRevokeOthers(Boolean(checked))}
              />
              <FieldLabel htmlFor="revoke-sessions" className="font-normal">
                Sign out all other active devices
              </FieldLabel>
            </Field>

            {passwordError ? (
              <Alert variant="destructive">
                <AlertTitle>Password change failed</AlertTitle>
                <AlertDescription>{passwordError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button type="submit" disabled={passwordSaving}>
                {passwordSaving ? <Spinner data-icon="inline-start" /> : null}
                Update password
              </Button>
            </div>
          </FieldGroup>
        </form>
      </TabsContent>
    </Tabs>
  );
}

export function AccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const sessionQuery = useGetApiAuthGetSession();
  const storeUser = useAuthStore((state) => state.user);
  const user = sessionQuery.data?.user ?? storeUser;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Account settings</DialogTitle>
          <DialogDescription>
            Manage your profile name and security credentials.
          </DialogDescription>
        </DialogHeader>
        {open ? <AccountDialogBody user={user} onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
