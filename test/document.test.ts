import { Container } from "@earendil-works/pi-tui";
import { describe, expect, test } from "vitest";
import { NativeDocument } from "../src/document.ts";
import {
  BashExecutionComponent, assistant, block, documentWith, idleHandback, idleRail, idleThoughts, marker, toolExecution, userMessage,
} from "./fixtures/fake-pi.ts";

function render(messages: Container[], pane: "chat" | "activity", width = 40): string {
  return new NativeDocument(documentWith(messages), pane, idleThoughts(), idleRail(), idleHandback()).render(width).join("\n");
}

const user = userMessage("USER MARKER");
const tool = toolExecution("TOOL MARKER");
const mix = () => assistant("ANSWER MARKER", "THINKING MARKER");

describe("pane routing", () => {
  test("conversation shows the user message and the assistant prose", () => {
    const chat = render([user, mix(), tool], "chat");
    expect(chat).toContain("USER MARKER");
    expect(chat).toContain("ANSWER MARKER");
  });

  test("conversation hides thinking and tool output", () => {
    const chat = render([user, mix(), tool], "chat");
    expect(chat).not.toContain("THINKING MARKER");
    expect(chat).not.toContain("TOOL MARKER");
  });

  test("activity shows thinking and tool output and hides the conversation", () => {
    const activity = render([user, mix(), tool], "activity");
    expect(activity).toContain("THINKING MARKER");
    expect(activity).toContain("TOOL MARKER");
    expect(activity).not.toContain("USER MARKER");
    expect(activity).not.toContain("ANSWER MARKER");
  });

  test("an assistant with no prose of its own leaves the conversation empty", () => {
    expect(render([assistant("", "THINKING ONLY")], "chat").trim()).toBe("");
    expect(render([assistant("", "THINKING ONLY")], "activity")).toContain("THINKING ONLY");
  });

  test("a component this build has no rule for stays visible in activity", () => {
    const future = block(BashExecutionComponent, "FUTURE MARKER");
    expect(render([future], "activity")).toContain("FUTURE MARKER");
    expect(render([future], "chat")).not.toContain("FUTURE MARKER");
  });

  test("Pi's own opening block stays with the conversation", () => {
    const source = documentWith([user]);
    (source.children[0] as Container).addChild(marker("HEADER MARKER"));
    expect(new NativeDocument(source, "chat", idleThoughts(), idleRail(), idleHandback()).render(40).join("\n")).toContain("HEADER MARKER");
    expect(new NativeDocument(source, "activity", idleThoughts(), idleRail(), idleHandback()).render(40).join("\n")).not.toContain("HEADER MARKER");
  });
});
