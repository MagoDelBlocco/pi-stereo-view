import { MouseRegion, type Component, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { NativeDocument } from "../src/document.ts";
import { runsEnded, Thoughts } from "../src/thoughts.ts";
import { assistant, documentWith, idleHandback, idleRail, idleThoughts, marker } from "./fixtures/fake-pi.ts";

const column = (message: Component, thoughts: Thoughts, pane: "chat" | "activity" = "activity"): NativeDocument =>
  new NativeDocument(documentWith([message]), pane, thoughts, idleRail(), idleHandback());

/** A left click as Pi's mouse dispatch delivers it. */
const click: TuiMouseEvent = {
  type: "click", button: "left", x: 2, y: 1, screenX: 2, screenY: 1,
  width: 40, height: 8, shift: false, alt: false, ctrl: false,
};

/**
 * The first thinking region the column shows, inside the message it belongs to.
 *
 * The column holds whole messages, and a message holds its regions, so a click
 * has to be aimed as a reader would aim it: at the thought, not the message.
 */
function thought(pane: NativeDocument): MouseRegion {
  pane.render(40);
  const regions = pane.children.flatMap(child => {
    const held = (child as unknown as { contentContainer?: { children: Component[] } }).contentContainer;
    return (held?.children ?? []).filter(each => each.constructor.name === "MouseRegion");
  });
  const region = regions[0];
  if (!region) throw new Error(`no thinking region in: ${pane.render(40).join("\n")}`);
  return region as MouseRegion;
}

describe("an ended thought", () => {
  test("is one the model followed with a tool call", () => {
    expect(runsEnded([{ type: "thinking", thinking: "a" }, { type: "toolCall" }], false)).toEqual([true]);
  });

  test("is not one still leading a message that is streaming", () => {
    expect(runsEnded([{ type: "thinking", thinking: "a" }], false)).toEqual([false]);
    expect(runsEnded([{ type: "thinking", thinking: "a" }, { type: "text" }], false)).toEqual([false]);
    expect(runsEnded([{ type: "toolCall" }, { type: "thinking", thinking: "a" }], false)).toEqual([false]);
  });

  test("is every thought of a message that has stopped streaming", () => {
    expect(runsEnded([{ type: "thinking", thinking: "a" }, { type: "text" }], true)).toEqual([true]);
    expect(runsEnded([{ type: "thinking", thinking: "a" }], true)).toEqual([true]);
  });

  test("counts consecutive thinking parts as the run Pi renders as one", () => {
    expect(runsEnded([
      { type: "thinking", thinking: "a" },
      { type: "thinking", thinking: "b" },
      { type: "toolCall" },
    ], false)).toEqual([true]);
  });

  test("ignores thinking that never arrived", () => {
    expect(runsEnded([{ type: "thinking", thinking: "   " }, { type: "toolCall" }], false)).toEqual([]);
  });
});

describe("the Activity column", () => {
  test("folds a thought the model has finished thinking", () => {
    const shown = column(assistant("ANSWER MARKER", "THINKING MARKER", true), idleThoughts()).render(40).join("\n");
    expect(shown).toContain("Thought");
    expect(shown).not.toContain("THINKING MARKER");
  });

  test("folds a thought the model finished without a tool call", () => {
    const done = assistant("ANSWER MARKER", "THINKING MARKER", false, false);
    const shown = column(done, idleThoughts()).render(40).join("\n");
    expect(shown).toContain("Thought");
    expect(shown).not.toContain("THINKING MARKER");
  });

  test("leaves a thought still being thought in the open", () => {
    const shown = column(assistant("ANSWER MARKER", "THINKING MARKER", false), idleThoughts()).render(40).join("\n");
    expect(shown).toContain("THINKING MARKER");
    expect(shown).not.toContain("Thought");
  });

  test("paints the folded line as the theme is told to", () => {
    const styled = new Thoughts(text => `<${text}>`, () => {});
    expect(column(assistant("ANSWER MARKER", "THINKING MARKER", true), styled).render(40).join("\n")).toContain("<Thought>");
  });

  test("keeps the prose in Conversation, folded thought and all", () => {
    const shown = column(assistant("ANSWER MARKER", "THINKING MARKER", true), idleThoughts(), "chat").render(40).join("\n");
    expect(shown).toContain("ANSWER MARKER");
    expect(shown).not.toContain("Thought");
  });
});

describe("a click on the folded line", () => {
  test("opens that thought, and asks for a redraw", () => {
    let redraws = 0;
    const message = assistant("ANSWER MARKER", "THINKING MARKER", true);
    const pane = column(message, new Thoughts(text => text, () => redraws++));
    (thought(pane) as MouseRegion).handleMouse(click);
    const shown = pane.render(40).join("\n");
    expect(shown).toContain("THINKING MARKER");
    expect(shown).not.toContain("Thought");
    expect(redraws, "the reader should see it open").toBe(1);
  });

  test("keeps it open in every frame after", () => {
    const message = assistant("ANSWER MARKER", "THINKING MARKER", true);
    const pane = column(message, idleThoughts());
    (thought(pane) as MouseRegion).handleMouse(click);
    for (let pass = 0; pass < 3; pass++) {
      expect(pane.render(40).join("\n")).toContain("THINKING MARKER");
    }
  });

  test("leaves other thoughts of the same message folded", () => {
    const first = assistant("FIRST ANSWER", "FIRST THINKING", true);
    const second = assistant("SECOND ANSWER", "SECOND THINKING", true);
    const pane = new NativeDocument(documentWith([first, second]), "activity", idleThoughts(), idleRail(), idleHandback());
    (thought(pane) as MouseRegion).handleMouse(click);
    const shown = pane.render(40).join("\n");
    expect(shown).toContain("FIRST THINKING");
    expect(shown).toContain("Thought");
    expect(shown).not.toContain("SECOND THINKING");
  });

  test("does not answer a drag or a right click", () => {
    const pane = column(assistant("ANSWER MARKER", "THINKING MARKER", true), idleThoughts());
    (thought(pane) as MouseRegion).handleMouse({ ...click, type: "drag" });
    (thought(pane) as MouseRegion).handleMouse({ ...click, button: "right" });
    expect(pane.render(40).join("\n")).toContain("Thought");
  });
});

describe("a projection that meets something else", () => {
  test("leaves blocks that are not thinking regions alone", () => {
    const plain = marker("PLAIN MARKER");
    const pane = new NativeDocument(documentWith([plain]), "activity", idleThoughts(), idleRail(), idleHandback());
    expect(pane.render(40).join("\n")).toContain("PLAIN MARKER");
  });
});
