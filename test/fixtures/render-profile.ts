import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Component, TUI } from "@earendil-works/pi-tui";
import { EMPTY, sample, settle, type Sample } from "./timings.ts";
import { borrowTui } from "./tui.ts";

export type { Sample };

/** Timings for the split and for unsplit Pi, over one settled session. */
export interface RenderProfile {
  width: number;
  iterations: number;
  /** Content rows in Pi's message list, which is what a frame's cost scales with. */
  content: number;
  messages: number;
  mounted: boolean;
  split: Sample;
  native: Sample;
}

type Host = TUI & {
  layoutRoot?: Component;
  setLayoutRoot(component: Component | undefined): void;
  renderNow(force?: boolean): void;
  terminal: { rows: number; columns: number };
};

/**
 * Pi's message list, read from its own root: transcript, its document, the list.
 *
 * Only the native tree is read. The split holds the same messages in its own
 * projections, and measuring content twice would only measure the reader's error.
 */
function messageList(native: Component): Component[] {
  const document = (native as { children?: unknown[] }).children?.[0] as { child?: { children?: unknown[] } } | undefined;
  const list = document?.child?.children?.[2] as { children?: unknown[] } | undefined;
  return Array.isArray(list?.children) ? list.children as Component[] : [];
}

const nativeOf = (root: Component | undefined): Component | undefined =>
  (root as unknown as { stereoViewNativeRoot?: Component } | undefined)?.stereoViewNativeRoot;

const unmeasured = (width: number): RenderProfile => ({
  width, iterations: 0, content: 0, messages: 0, mounted: false, split: EMPTY, native: EMPTY,
});

/** Measures the split, then Pi's own history, over the same content in one process. */
async function measure(host: Host, width: number): Promise<RenderProfile> {
  const split = host.layoutRoot;
  const native = nativeOf(split);
  if (!split || !native) return unmeasured(width);

  const list = messageList(native);
  const content = list.reduce((total, child) => total + child.render(width).length, 0);
  const ours = sample(split, width, () => host.renderNow(true));
  host.setLayoutRoot(native);
  await settle();
  const theirs = sample(native, width, () => host.renderNow(true));
  host.setLayoutRoot(split);
  await settle();
  return {
    width,
    iterations: ours.frame.length,
    content,
    messages: list.length,
    mounted: true,
    split: ours,
    native: theirs,
  };
}

/** The extension's own render cost, beside unsplit Pi's, on one long session. */
export default function renderProfile(pi: ExtensionAPI): void {
  let tui: Host | undefined;

  pi.on("session_start", async (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    tui = await borrowTui<Host>(ctx);
  });

  pi.on("agent_before_settle", async (_event, ctx) => {
    if (!tui) return;
    const file = process.env.STEREO_VIEW_PROFILE_FILE ?? path.join(ctx.cwd, "profile.json");
    const profile = await measure(tui, tui.terminal.columns).catch(error => ({ ...unmeasured(0), failed: String(error) }));
    await writeFile(file, JSON.stringify(profile));
  });
}
