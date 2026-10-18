import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/**
 * Adds a thinking block to every assistant message.
 *
 * The scripted provider emits no thinking, and thinking is the one assistant
 * part that belongs to Activity while its prose belongs to Conversation, so
 * split tests need a message that carries both.
 */
export default function thinkingInject(pi: ExtensionAPI): void {
  pi.on("message_end", event => {
    if (event.message.role !== "assistant") return;
    return {
      message: {
        ...event.message,
        content: [{ type: "thinking", thinking: "INJECTED THINKING" }, ...event.message.content],
      },
    };
  });
}
