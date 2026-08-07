import { app } from "@microsoft/teams-js";

export type HostKind = "teams" | "browser" | "unknown";

export interface HostInfo {
  kind: HostKind;
  theme: "default" | "dark" | "contrast";
  locale: string;
  userDisplayName?: string;
}

const defaultInfo: HostInfo = {
  kind: "browser",
  theme: "default",
  locale: navigator.language || "de-DE",
  userDisplayName: "Alex Müller",
};

/**
 * Initialize Teams JS when running inside a Teams client.
 * Falls back silently for local browser demos.
 */
export async function initHost(): Promise<HostInfo> {
  try {
    await app.initialize();
    const ctx = await app.getContext();
    const theme =
      ctx.app?.theme === "dark"
        ? "dark"
        : ctx.app?.theme === "contrast"
          ? "contrast"
          : "default";

    app.notifySuccess();

    return {
      kind: "teams",
      theme,
      locale: ctx.app?.locale || defaultInfo.locale,
      userDisplayName: ctx.user?.displayName,
    };
  } catch (error) {
    console.warn("[teams] Host init failed; using browser fallback.", error);
    return defaultInfo;
  }
}

export function subscribeTheme(onTheme: (t: HostInfo["theme"]) => void): () => void {
  try {
    const handler = (theme: string) => {
      if (theme === "dark" || theme === "contrast" || theme === "default") {
        onTheme(theme);
      }
    };
    app.registerOnThemeChangeHandler(handler);
    return () => {
      /* teams-js has no unregister in older builds — no-op */
    };
  } catch (error) {
    console.warn("[teams] Theme subscription unavailable.", error);
    return () => {};
  }
}

/**
 * Ob die gemockte Teams-Chrome gerendert werden soll.
 *
 * - In echtem Teams: immer false (Client liefert den Rahmen)
 * - Im Browser: default true
 * - Override: ?chrome=0 | ?chrome=1 | ?mockTeams=0 | ?mockTeams=1
 */
export function shouldShowTeamsChrome(host: HostInfo): boolean {
  if (typeof window === "undefined") return false;

  const q = new URLSearchParams(window.location.search);
  const raw = q.get("chrome") ?? q.get("mockTeams");

  if (raw === "0" || raw === "false" || raw === "off") return false;
  if (raw === "1" || raw === "true" || raw === "on") return true;

  // Echte Teams-Integration: keinen Fake-Rahmen
  if (host.kind === "teams") return false;

  return true;
}
