import { describe, expect, test } from "vitest";
import { NativeDocument } from "../src/document.ts";
import { assistant, documentWith, idleHandback, idleRail, idleThoughts, rebuild, toolExecution, userMessage } from "./fixtures/fake-pi.ts";

const PASSES = 3;

/** Renders one column repeatedly, as the terminal does across frames. */
function passes(pane: "chat" | "activity", source: ReturnType<typeof documentWith>): string[] {
  const column = new NativeDocument(source, pane, idleThoughts(), idleRail(), idleHandback());
  return Array.from({ length: PASSES }, () => column.render(40).join("\n"));
}

describe("projection across repeated renders", () => {
  test("every render of a column shows the conversation, not only the first", () => {
    const source = documentWith([userMessage("USER MARKER"), assistant("ANSWER MARKER")]);
    for (const frame of passes("chat", source)) {
      expect(frame).toContain("USER MARKER");
      expect(frame).toContain("ANSWER MARKER");
    }
  });

  test("both columns keep their own share on every render", () => {
    const source = documentWith([userMessage("USER MARKER"), assistant("ANSWER MARKER", "THINKING MARKER"), toolExecution("TOOL MARKER")]);
    for (const frame of passes("chat", source)) {
      expect(frame).toContain("ANSWER MARKER");
      expect(frame).not.toContain("THINKING MARKER");
    }
    for (const frame of passes("activity", source)) {
      expect(frame).toContain("THINKING MARKER");
      expect(frame).not.toContain("ANSWER MARKER");
    }
  });

  test("follows text Pi rebuilds into the same message", () => {
    const message = assistant("FIRST ANSWER");
    const column = new NativeDocument(documentWith([message]), "chat", idleThoughts(), idleRail(), idleHandback());
    expect(column.render(40).join("\n")).toContain("FIRST ANSWER");
    rebuild(message, "SECOND ANSWER");
    const frame = column.render(40).join("\n");
    expect(frame).toContain("SECOND ANSWER");
    expect(frame).not.toContain("FIRST ANSWER");
  });

  test("a message whose prose moves out drops out of the column entirely", () => {
    const message = assistant("ANSWER MARKER", "THINKING MARKER");
    const source = documentWith([message, userMessage("USER MARKER")]);
    const column = new NativeDocument(source, "chat", idleThoughts(), idleRail(), idleHandback());
    expect(column.render(40).join("\n")).toContain("ANSWER MARKER");
    rebuild(message, "", "THINKING ONLY");
    const frame = column.render(40).join("\n");
    expect(frame).not.toContain("ANSWER MARKER");
    expect(frame).toContain("USER MARKER");
  });
});
