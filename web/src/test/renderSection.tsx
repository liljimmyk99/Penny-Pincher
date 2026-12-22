import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import { ApiProvider, createApiClient, meQueryKey } from "../api";
import { createSession } from "../auth";
import { SessionProvider } from "../auth/SessionProvider";
import { fakeAuth, testMe } from "./fakeAuth";

/** Test-only: answers a request, or `undefined` for "not handled" (the test fails). */
export type Handler = (req: Request, url: URL) => Response | Promise<Response | undefined> | undefined;
export type Call = { method: string; path: string; search: string; body?: unknown };

/**
 * Renders one Settings section against a fake API, with a Toaster; records every call.
 * The signed-in user is already in the cache, and a request the handler doesn't answer fails.
 * @param ui - The section to render.
 * @param handler - Answers the requests.
 * @returns The calls so far, the query client and a user to act with.
 */
export function renderSection(ui: ReactElement, handler: Handler) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (req: Request) => {
    const url = new URL(req.url);
    const text = req.method === "GET" ? "" : await req.clone().text();
    calls.push({ method: req.method, path: url.pathname, search: url.search, body: text ? JSON.parse(text) : undefined });
    const answer = await handler(req, url);
    if (answer) return answer;
    throw new Error(`unexpected ${req.method} ${url.pathname}`);
  });
  const auth = fakeAuth("test-token");
  const session = createSession(auth);
  const api = createApiClient({
    baseUrl: "http://api.test",
    getToken: auth.getToken,
    onSessionError: session.end,
    fetch: fetchMock as unknown as typeof fetch,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(meQueryKey, testMe);
  render(
    <SessionProvider session={session}>
      <ApiProvider client={api} queryClient={queryClient}>
        <MemoryRouter>{ui}</MemoryRouter>
        <Toaster />
      </ApiProvider>
    </SessionProvider>,
  );
  return { calls, queryClient, user: userEvent.setup() };
}

/**
 * A `409` in the API's standard error shape.
 * @param code - The error code.
 * @param message - The error text.
 * @returns The response.
 */
export const conflict = (code: string, message: string) =>
  Response.json({ error: { code, message } }, { status: 409 });
