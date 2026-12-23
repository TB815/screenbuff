"use client";

import { Body } from "@screenbuff/ui";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  CHECK_FAILED_COPY,
  CHECK_WAIT_MS,
  checkWasRefused,
  TURNSTILE_SCRIPT,
} from "../../lib/turnstile";

/** The parts of Cloudflare's browser API used here. */
interface TurnstileApi {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}
const api = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

let loading: Promise<TurnstileApi> | undefined;

/** Loads Cloudflare's script once. A failed or stuck load is forgotten, so the next call tries again. */
function loadTurnstile(): Promise<TurnstileApi> {
  const ready = api();
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const giveUp = () => {
      clearTimeout(timer);
      script.remove();
      loading = undefined;
      reject(new Error("Turnstile didn't load"));
    };
    const timer = setTimeout(giveUp, CHECK_WAIT_MS);
    script.src = TURNSTILE_SCRIPT;
    script.onerror = giveUp;
    script.onload = () => {
      const loaded = api();
      // Some ad blockers answer with an empty script.
      if (!loaded) return giveUp();
      clearTimeout(timer);
      resolve(loaded);
    };
    document.head.append(script);
  });
  return loading;
}

export type CheckResult =
  | { kind: "token"; token: string }
  /** The check ran and Cloudflare said no. */
  | { kind: "refused" }
  /** The check couldn't run: script blocked, no network, Cloudflare down, or a wrong setting. */
  | { kind: "unavailable" }
  /** The person left the page or step meanwhile. */
  | { kind: "cancelled" };

export interface HumanCheckHandle {
  /** A token to send with one request. Waits for a check that is running, or starts one. */
  getToken(): Promise<CheckResult>;
  /** Gets the next token ready (each works once). Does nothing while a check is running. */
  prepare(): void;
}

// Tokens last five minutes. Stop using one a little earlier, so it can't run out on the way.
const TOKEN_LIFE_MS = 4.5 * 60_000;
// How long someone with a box to tick gets before the button is handed back.
const INTERACTIVE_WAIT_MS = 2 * 60_000;

interface Props {
  siteKey: string;
  /** Start checking right away, so a token is usually ready before the button is pressed. */
  startNow: boolean;
  /** Show the failure words: the last attempt didn't get through. */
  failed: boolean;
  ref: Ref<HumanCheckHandle>;
}

/**
 * The bot check at sign-in (Cloudflare Turnstile). Most people never see it: the widget appears only
 * when Cloudflare needs them to do something. Put it below the buttons: its space is kept free, so
 * nothing moves when it or its words appear.
 */
export function HumanCheck({ siteKey, startNow, failed, ref }: Props) {
  const container = useRef<HTMLDivElement>(null);
  // "waiting": someone pressed the button and the check is still running.
  const [waiting, setWaiting] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const check = useRef<HumanCheckHandle>(null);

  useEffect(() => {
    let widget: string | undefined;
    let running = false;
    let needsPerson = false;
    let gone = false;
    let token: { value: string; at: number } | undefined;
    let waiter: ((result: CheckResult) => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function answer(result: CheckResult) {
      clearTimeout(timer);
      const waiting = waiter;
      waiter = undefined;
      if (!waiting) return;
      if (!gone) setWaiting(false);
      waiting(result);
    }
    /** (Re)starts the clock for whoever is waiting. Someone solving a puzzle isn't hurried. */
    function giveTime() {
      clearTimeout(timer);
      if (!waiter) return;
      timer = setTimeout(
        () => {
          // Let the next press start over. If this check still finishes, its token is kept.
          running = false;
          answer({ kind: "unavailable" });
        },
        needsPerson ? INTERACTIVE_WAIT_MS : CHECK_WAIT_MS,
      );
    }
    function setNeedsPerson(needed: boolean) {
      needsPerson = needed;
      if (gone) return;
      setInteractive(needed);
      giveTime();
    }
    function finish(result: CheckResult) {
      running = false;
      setNeedsPerson(false);
      if (result.kind === "token" && !waiter) token = { value: result.token, at: Date.now() };
      answer(result);
    }

    function start() {
      if (running || gone) return;
      running = true;
      token = undefined;
      loadTurnstile().then(
        (turnstile) => {
          if (gone || !container.current) return;
          try {
            if (widget !== undefined) return turnstile.reset(widget);
            widget = turnstile.render(container.current, {
              sitekey: siteKey,
              theme: "dark",
              // Cloudflare's normal widget needs 300 pixels.
              size: container.current.clientWidth < 300 ? "compact" : "flexible",
              appearance: "interaction-only",
              // Pressing the button is what tries again, so an idle page stays quiet.
              retry: "never",
              "refresh-expired": "never",
              "refresh-timeout": "never",
              "response-field": false,
              callback: (value: string) => finish({ kind: "token", token: value }),
              "error-callback": (code: unknown) => {
                finish({ kind: checkWasRefused(code) ? "refused" : "unavailable" });
                return true; // Handled here: nothing for Cloudflare to log.
              },
              "expired-callback": () => (token = undefined),
              "before-interactive-callback": () => setNeedsPerson(true),
              "after-interactive-callback": () => setNeedsPerson(false),
              "timeout-callback": () => finish({ kind: "unavailable" }),
              "unsupported-callback": () => {
                finish({ kind: "unavailable" });
                return true;
              },
            });
          } catch {
            finish({ kind: "unavailable" });
          }
        },
        () => finish({ kind: "unavailable" }),
      );
    }

    check.current = {
      getToken() {
        const ready = token;
        token = undefined;
        if (ready && Date.now() - ready.at < TOKEN_LIFE_MS) {
          return Promise.resolve({ kind: "token", token: ready.value });
        }
        return new Promise((resolve) => {
          waiter = resolve;
          setWaiting(true);
          start();
          giveTime();
        });
      },
      prepare: start,
    };
    if (startNow) start();

    return () => {
      gone = true;
      check.current = null;
      if (widget !== undefined) api()?.remove(widget);
      answer({ kind: "cancelled" });
    };
  }, [siteKey, startNow]);

  useImperativeHandle(
    ref,
    () => ({
      getToken: () => check.current?.getToken() ?? Promise.resolve({ kind: "unavailable" }),
      prepare: () => check.current?.prepare(),
    }),
    [],
  );

  return (
    <div data-human-check="" style={{ minHeight: 124 }}>
      <div role="status">
        {interactive ? (
          <Body color="$textSoft">
            {waiting
              ? "Finish the check below and we'll send your code."
              : "Finish the check below."}
          </Body>
        ) : waiting ? (
          <Body color="$textSoft">Checking you&apos;re human…</Body>
        ) : null}
      </div>
      {failed && !waiting && !interactive ? (
        <Body role="alert" color="$danger">
          {CHECK_FAILED_COPY}
        </Body>
      ) : null}
      <div ref={container} style={{ marginTop: interactive ? 8 : 0 }} />
    </div>
  );
}
