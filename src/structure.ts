import { isViewportTUI, type Component, type Container, type ScrollView, type TUI, type VStack } from "@earendil-works/pi-tui";

/** The three fullscreen pieces this extension rearranges. */
export interface NativeHistory {
  readonly root: Container;
  readonly transcript: ScrollView;
  readonly document: Container;
  readonly dock: VStack;
}

export type HistoryProbe = { ok: true; history: NativeHistory } | { ok: false; reason: string };

/**
 * Reason reported for any shape mismatch. Pi's fullscreen layout is one
 * structure; distinguishing which part moved would not change what the user
 * can do about it, so the warning stays short and specific about the need.
 */
export const UNSUPPORTED_LAYOUT = "pi-stereo-view: Pi's fullscreen history is not supported by this version";

const nameOf = (value: unknown): string => (value as { constructor?: { name?: string } })?.constructor?.name ?? "";

const childrenOf = (value: unknown): Component[] | undefined => (value as { children?: Component[] })?.children;

/** Match a Pi component by class name and, when given, child count. */
function isType(value: unknown, name: string, children?: number): boolean {
  if (nameOf(value) !== name) return false;
  return children === undefined || childrenOf(value)?.length === children;
}

/** Pi's message list: the third child of the history document. */
function isMessageList(candidate: unknown): boolean {
  return isType(candidate, "Container", 3) && Array.isArray(childrenOf(childrenOf(candidate)?.[2]));
}

/** The history document, when the candidate is the scroll view Pi mounts it in. */
function transcriptDocument(candidate: unknown): Container | undefined {
  if (!isType(candidate, "ScrollView")) return undefined;
  const child = (candidate as { child?: Component }).child;
  return child === childrenOf(candidate)?.[0] && isMessageList(child) ? (child as Container) : undefined;
}

/** Pick the transcript, document and dock out of a candidate root. */
function readHistory(root: Container): NativeHistory | undefined {
  const [transcript, dock] = childrenOf(root) ?? [];
  const document = transcriptDocument(transcript);
  if (!document || !isType(dock, "VStack")) return undefined;
  return { root, transcript: transcript as ScrollView, document, dock: dock as VStack };
}

/**
 * Reads Pi's fullscreen layout tree, or explains why it could not.
 *
 * Every assumption is checked before use, so a Pi that changes shape leaves
 * the native history in place instead of rendering a broken split. Component
 * classes are matched by name because Pi does not export them.
 */
export function probeHistory(tui: TUI): HistoryProbe {
  if (!isViewportTUI(tui)) return { ok: false, reason: "pi-stereo-view: split history needs Pi fullscreen mode" };
  const root = (tui as unknown as { layoutRoot?: Container }).layoutRoot;
  const history = root && isType(root, "VStack", 2) ? readHistory(root) : undefined;
  return history ? { ok: true, history } : { ok: false, reason: UNSUPPORTED_LAYOUT };
}
