import { Container, ScrollView, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { createColumn } from "../src/columns.ts";

/** A pointer event as Pi's normalized mouse events look to a component. */
const event = (over: Partial<TuiMouseEvent>): TuiMouseEvent => ({
  type: "press", button: "left", x: 4, y: 8, screenX: 4, screenY: 8,
  width: 71, height: 34, shift: false, alt: false, ctrl: false,
  ...over,
});

const column = (onPress: () => void): ReturnType<typeof createColumn> =>
  createColumn(new Container(), new ScrollView(new Container()), onPress);

describe("a history column", () => {
  test("reports a press, so the keyboard can follow the pointer", () => {
    const seen: string[] = [];
    column(() => seen.push("press")).handleMouse(event({}));
    expect(seen).toEqual(["press"]);
  });

  test("reports each press, and nothing else", () => {
    const seen: string[] = [];
    const target = column(() => seen.push("press"));
    target.handleMouse(event({}));
    target.handleMouse(event({ type: "drag" }));
    target.handleMouse(event({ type: "release" }));
    target.handleMouse(event({ type: "wheel", button: "none" }));
    expect(seen).toEqual(["press"]);
  });

  test("claims no leftover wheel movement", () => {
    expect(column(() => {}).scrollBy(3)).toBe(0);
  });

  test("does not claim to have handled the press, leaving selection to Pi", () => {
    expect(column(() => {}).handleMouse(event({}))).toBeUndefined();
  });

  test("leaves the keyboard unclaimed until the layout says otherwise", () => {
    const view = column(() => {});
    expect(view.primary).toBe(false);
    view.markPrimary(true);
    expect(view.primary).toBe(true);
    view.markPrimary(false);
    expect(view.primary).toBe(false);
  });
});
