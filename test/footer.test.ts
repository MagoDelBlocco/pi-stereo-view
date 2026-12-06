import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { describe, expect, test } from "vitest";
import { installFooter } from "../src/footer.ts";

describe("compact session footer", () => {
  test("shows cwd, numeric usage, and live statuses without the bar or speed counter", () => {
    let leafId = "first";
    let usageReads = 0;
    let footer: { render(width: number): string[] } | undefined;
    const statuses = new Map<string, string>([["todo", "todo: working"]]);
    const theme = { fg: (_color: string, text: string) => text, bg: (_color: string, text: string) => text };
    const ctx = {
      cwd: "/work/project",
      model: { contextWindow: 1_000_000 },
      isIdle: () => true,
      getContextUsage: () => { usageReads++; return { tokens: leafId === "first" ? 232_000 : 250_000 }; },
      sessionManager: { getSessionId: () => "session", getLeafId: () => leafId, getEntryCount: () => leafId === "first" ? 1 : 2 },
      ui: { setFooter: (factory: (tui: unknown, theme: unknown, data: unknown) => typeof footer) => {
        footer = factory({}, theme, { getExtensionStatuses: () => statuses });
      } },
    } as unknown as ExtensionContext;
    installFooter(ctx);
    expect(footer).toBeDefined();
    expect(footer!.render(80)).toEqual(["/work/project | 232k/1m (23%)", "todo: working"]);
    expect(footer!.render(80)).toEqual(["/work/project | 232k/1m (23%)", "todo: working"]);
    expect(usageReads).toBe(1);
    statuses.set("guardrails", "guardrails: active");
    leafId = "second";
    expect(footer!.render(80)).toEqual(["/work/project | 250k/1m (25%)", "todo: working │ guardrails: active"]);
    expect(usageReads).toBe(2);
  });
});
