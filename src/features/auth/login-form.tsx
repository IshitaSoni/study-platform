"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendSignInLink, signInWithGoogle, type SignInState } from "./actions";

const idle: SignInState = { status: "idle", message: "" };

export function LoginForm({ initialError }: { initialError?: string }) {
  const [email, emailAction, sending] = useActionState(
    sendSignInLink,
    initialError ? { status: "error" as const, message: initialError } : idle,
  );
  const [google, googleAction, redirecting] = useActionState(signInWithGoogle, idle);
  const message = google.message || email.message;
  const isError = google.status === "error" || email.status === "error";

  return (
    <div className="grid w-full gap-5 rounded-xl border bg-card p-5 text-left shadow-sm sm:p-6">
      <form action={googleAction}>
        <Button type="submit" variant="outline" size="lg" className="w-full" disabled={redirecting}>
          Continue with Google
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">or use your email</p>

      <form action={emailAction} className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <Button type="submit" size="lg" disabled={sending}>
          {sending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>

      <p
        role="status"
        className={`min-h-5 text-sm ${isError ? "text-destructive" : "text-foreground"}`}
      >
        {message}
      </p>
    </div>
  );
}
