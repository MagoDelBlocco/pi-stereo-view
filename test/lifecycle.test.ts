import { Container, ScrollView, VStack, type TUI } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { TranscriptLayout } from "../src/layout.ts";
import { Handback } from "../src/handback.ts";
import { UNSUPPORTED_LAYOUT } from "../src/structure.ts";

/**
 * Pi marks a fullscreen renderer with this registered symbol. Read from the
 * registry rather than imported, because pi-tui does not re-export it.
 */
const VIEWPORT = Symbol.for("@earendil-works/pi-tui/viewport");

interface Host {
  [key: symbol]: unknown;
  layoutRoot: unknown;
  terminal: { rows: number; cols: number };
  setLayoutRoot(component: unknown): void;
  requestRender(): void;
}

/** A host that records every root it is handed, as Pi's renderer would be handed one. */
function fakeHost(root: unknown): { host: Host; given: unknown[] } {
  const given: unknown[] = [];
  const host = {
    [VIEWPORT]: true,
    layoutRoot: root,
    terminal: { rows: 40, cols: 120 },
    setLayoutRoot(component: unknown): void {
      given.push(component);
      host.layoutRoot = component;
    },
    requestRender(): void {},
  };
  return { host: host as Host, given };
}

/** The host is a stand-in for Pi's fullscreen renderer, which the typings do not describe. */
const attach = (pane: TranscriptLayout, host: Host): void => pane.attach(host as unknown as TUI);

/** Pi's fullscreen tree: a transcript over a dock, the document inside the transcript. */
function piTree(): { root: VStack; messages: Container } {
  const document = new Container();
  document.addChild(new Container());
  document.addChild(new Container());
  const messages = new Container();
  messages.addChild(new Container());
  document.addChild(messages);
  const root = new VStack([
    { component: new ScrollView(document), basis: 0, grow: 1 },
    { component: new VStack(), basis: "auto" },
  ]);
  return { root, messages };
}

/** A layout plus the warnings it reported. */
function layout(): TranscriptLayout & { warnings: string[] } {
  const warnings: string[] = [];
  const paint = (text: string): string => text;
  const idle = new Handback(() => false, paint, undefined, () => {});
  return Object.assign(
    new TranscriptLayout(message => warnings.push(message), paint, paint, paint, undefined, idle),
    { warnings },
  );
}

describe("mounting and restoring", () => {
  test("takes over a supported tree and gives Pi's own root back", () => {
    const { root } = piTree();
    const { host, given } = fakeHost(root);
    const pane = layout();
    attach(pane, host);
    expect(host.layoutRoot, "the split should be showing").not.toBe(root);
    expect(pane.warnings).toEqual([]);
    pane.dispose();
    expect(given.at(-1), "Pi's own root should be the last root handed back").toBe(root);
  });

  test("attaching twice shows one split and reports nothing", () => {
    const { root } = piTree();
    const { host, given } = fakeHost(root);
    const pane = layout();
    attach(pane, host);
    const split = host.layoutRoot;
    attach(pane, host);
    expect(host.layoutRoot).toBe(split);
    expect(given.filter(component => component === root)).toEqual([]);
    expect(pane.warnings, "a retry on a working split is not a problem").toEqual([]);
  });

  test("leaves Pi's tree alone when it is not the history this extension knows", () => {
    const stranger = new Container();
    const { host, given } = fakeHost(stranger);
    const pane = layout();
    attach(pane, host);
    expect(host.layoutRoot, "an unsupported tree must keep what it had").toBe(stranger);
    expect(given, "nothing may be mounted over it").toEqual([]);
    expect(pane.warnings).toEqual([UNSUPPORTED_LAYOUT]);
  });

  test("reports one warning however often the same failure recurs", () => {
    const { host } = fakeHost(new Container());
    const pane = layout();
    attach(pane, host);
    attach(pane, host);
    pane.warnOnce(UNSUPPORTED_LAYOUT);
    expect(pane.warnings).toEqual([UNSUPPORTED_LAYOUT]);
  });

  test("restores nothing it never took, even when asked to dispose", () => {
    const stranger = new Container();
    const { host, given } = fakeHost(stranger);
    const pane = layout();
    attach(pane, host);
    pane.dispose();
    expect(given, "a layout that never mounted must not rewrite the host").toEqual([]);
    expect(host.layoutRoot).toBe(stranger);
  });

  test("a second copy adopts the split a first copy mounted, as after /reload", () => {
    const { root } = piTree();
    const { host } = fakeHost(root);
    const first = layout();
    attach(first, host);
    const split = host.layoutRoot;
    const second = layout();
    attach(second, host);
    expect(second.warnings, "the split already works; the new copy must not call it unsupported").toEqual([]);
    expect(host.layoutRoot, "the working split stays").toBe(split);
    second.dispose();
    expect(host.layoutRoot, "the copy that took responsibility gives Pi's root back").toBe(root);
  });

  test("a copy which adopted a split does not disturb the copy that mounted it", () => {
    const { root } = piTree();
    const { host } = fakeHost(root);
    const first = layout();
    attach(first, host);
    const second = layout();
    attach(second, host);
    second.dispose();
    expect(first.isMounted(), "the mount is gone, so the first copy must know it").toBe(false);
    first.dispose();
    expect(host.layoutRoot).toBe(root);
  });
});
