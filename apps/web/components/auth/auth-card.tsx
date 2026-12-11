"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetApiAuthGetSessionQueryKey,
  usePostApiAuthSignInEmail,
  usePostApiAuthSignUpEmail,
} from "@repo/ui-clients";
import { ArrowLeftIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/use-auth-store";

export function AuthCard({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const signIn = usePostApiAuthSignInEmail();
  const signUp = usePostApiAuthSignUpEmail();
  const pending = signIn.isPending || signUp.isPending;
  const isLogin = mode === "login";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      const response = isLogin
        ? await signIn.mutateAsync({ data: { email, password } })
        : await signUp.mutateAsync({ data: { name, email, password } });
      setAuth({ user: response.user, token: response.token });
      await queryClient.invalidateQueries({ queryKey: getGetApiAuthGetSessionQueryKey() });
      router.push("/app");
    } catch (cause) {
      setError(apiErrorMessage(cause, isLogin ? "Sign in failed." : "Sign up failed."));
    }
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{isLogin ? "Welcome back" : "Create your account"}</CardTitle>
          <CardDescription>
            {isLogin
              ? "Sign in to continue to your DocLens workspace."
              : "Sign up to start chatting with your documents."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit}>
            <FieldGroup>
              {!isLogin ? (
                <Field>
                  <FieldLabel htmlFor="name">Name</FieldLabel>
                  <Input
                    id="name"
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    minLength={1}
                    maxLength={100}
                  />
                </Field>
              ) : null}
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  maxLength={255}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={isLogin ? 1 : 8}
                  maxLength={128}
                />
              </Field>
              {error ? (
                <Alert variant="destructive">
                  <AlertTitle>Something went wrong</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
              <Button type="submit" className="w-full" disabled={pending}>
                {pending ? <Spinner data-icon="inline-start" /> : null}
                {isLogin ? "Sign in" : "Sign up"}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-2">
          <p className="text-center text-sm text-muted-foreground">
            {isLogin ? (
              <>
                New to DocLens?{" "}
                <Button variant="link" size="sm" render={<Link href="/signup" />}>
                  Create an account
                </Button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Button variant="link" size="sm" render={<Link href="/login" />}>
                  Sign in
                </Button>
              </>
            )}
          </p>
          <Button variant="ghost" size="sm" render={<Link href="/" />}>
            <ArrowLeftIcon data-icon="inline-start" />
            Back to home
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
