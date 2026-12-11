"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetApiAuthGetSessionQueryKey,
  useGetApiAuthGetSession,
  usePostApiAuthSignInEmail,
  usePostApiAuthSignUpEmail,
} from "@repo/ui-clients";
import { ArrowLeftIcon } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ThemeToggle } from "@/components/workspace/theme-toggle";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/use-auth-store";

export function AuthCard({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const sessionQuery = useGetApiAuthGetSession();
  const signIn = usePostApiAuthSignInEmail();
  const signUp = usePostApiAuthSignUpEmail();
  const pending = signIn.isPending || signUp.isPending;
  const isLogin = mode === "login";

  useEffect(() => {
    if (sessionQuery.isLoading) return;
    if (sessionQuery.data?.user) {
      router.replace("/app");
    } else {
      clearAuth();
    }
  }, [clearAuth, router, sessionQuery.data, sessionQuery.isLoading]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      const response = isLogin
        ? await signIn.mutateAsync({ data: { email: email.trim(), password } })
        : await signUp.mutateAsync({ data: { name: name.trim(), email: email.trim(), password } });
      setAuth({ user: response.user, token: response.token });
      await queryClient.invalidateQueries({ queryKey: getGetApiAuthGetSessionQueryKey() });
      router.replace("/app");
    } catch (cause) {
      setError(apiErrorMessage(cause, isLogin ? "Sign in failed." : "Sign up failed."));
    }
  }

  if (sessionQuery.isLoading || sessionQuery.data?.user) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6">
        <Card className="w-full max-w-sm">
          <CardHeader className="items-center text-center">
            <BrandLogo size="lg" />
            <CardDescription>
              {sessionQuery.data?.user ? "Redirecting to your dashboard…" : "Checking your session…"}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <Link href="/" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <BrandLogo size="lg" />
      </Link>

      <Card className="w-full max-w-sm shadow-sm">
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
                <Button variant="link" size="sm" nativeButton={false} render={<Link href="/signup" />}>
                  Create an account
                </Button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Button variant="link" size="sm" nativeButton={false} render={<Link href="/login" />}>
                  Sign in
                </Button>
              </>
            )}
          </p>
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/" />}>
            <ArrowLeftIcon data-icon="inline-start" />
            Back to home
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
