import { CircleAlert } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { FormField } from "@/components/FormField";
import { PasswordInput } from "@/components/PasswordInput";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, errorMessage } from "../api";
import { Brand } from "../components/Brand";
import { useSession } from "./context";
import type { SessionNotice } from "./session";

/** The one line shown under a failed sign-in. It never says which half was wrong. */
function signInError(err: unknown): string {
  if (err instanceof ApiError && err.code === "rate_limited") {
    return "Too many attempts. Try again in a minute.";
  }
  return errorMessage(err);
}

/**
 * Sign in with a username and password. There is no sign-up, no Google and no
 * reset email: an admin creates accounts and resets forgotten passwords.
 */
export function SignInScreen({ notice }: { notice: SessionNotice | null }) {
  const session = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const ids = useId();
  const errorId = `${ids}-error`;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await session.signIn(username.trim(), password);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const failed = error !== null;
  const credentialError = error instanceof ApiError && error.code === "invalid_credentials";

  return (
    <AuthLayout footer>
      <form className="flex flex-col gap-[22px]" onSubmit={(e) => void onSubmit(e)}>
        <AuthHeading title="Sign in">Use the account your admin created for you</AuthHeading>

        {failed ? (
          <ErrorAlert id={errorId}>{signInError(error)}</ErrorAlert>
        ) : (
          notice && <ErrorAlert>Your session has expired. Please sign in again.</ErrorAlert>
        )}

        <div className="flex flex-col gap-4">
          <FormField label="Username">
            {(control) => (
              <Input
                {...control}
                type="text"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            )}
          </FormField>

          <FormField label="Password" invalid={credentialError} describedBy={credentialError ? errorId : undefined}>
            {(control) => (
              <PasswordInput
                {...control}
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </FormField>
        </div>

        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>

        <p className="m-0 text-center text-[13px] leading-normal text-muted-foreground">
          Forgot your password? Ask your admin for a reset.
        </p>
      </form>
    </AuthLayout>
  );
}

/** The title and lead line at the top of the auth card. */
export function AuthHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="m-0 text-[28px] font-semibold tracking-[-0.02em] focus:outline-none">{title}</h1>
      <p className="m-0 text-[15px] text-muted-foreground">{children}</p>
    </div>
  );
}

function ErrorAlert({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <Alert id={id} variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

/** The centered auth card: the brand above it, the server host below it (dark only). */
export function AuthLayout({ children, footer }: { children: ReactNode; footer?: boolean }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 py-8">
      <Brand />
      <Card className="w-full max-w-[420px] gap-[22px] px-6 pt-7 pb-6 shadow-[var(--shadow-raised)] min-[601px]:px-8 min-[601px]:pt-9 min-[601px]:pb-7">
        {children}
      </Card>
      {footer && <p className="m-0 text-xs text-muted-foreground">Server: {window.location.host}</p>}
    </main>
  );
}
