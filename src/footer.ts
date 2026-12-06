import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

/** Keep the compact session footer without the context bar or speed counter. */
export function installFooter(ctx: ExtensionContext): void {
  const session = ctx.sessionManager as typeof ctx.sessionManager & { getEntryCount?: () => number };
  let cached: { sessionId: string; leafId: string | null; entryCount?: number; model: typeof ctx.model; contextWindow: number; idle: boolean; tokens?: number } | undefined;
  ctx.ui.setFooter((_tui, theme, footerData) => ({
    invalidate(): void {},
    render(width: number): string[] {
      const contextWindow = ctx.model?.contextWindow;
      let usage: string;
      if (contextWindow) {
        const sessionId = session.getSessionId();
        const leafId = session.getLeafId();
        const entryCount = session.getEntryCount?.();
        const idle = ctx.isIdle();
        if (!cached || cached.sessionId !== sessionId || cached.leafId !== leafId || cached.entryCount !== entryCount || cached.model !== ctx.model || cached.contextWindow !== contextWindow || cached.idle !== idle) {
          cached = { sessionId, leafId, entryCount, model: ctx.model, contextWindow, idle, tokens: ctx.getContextUsage()?.tokens ?? undefined };
        }
        const used = cached?.tokens;
        usage = used === undefined
          ? `?/${formatTokens(contextWindow)}`
          : `${formatTokens(used)}/${formatTokens(contextWindow)} (${Math.round((used / contextWindow) * 100)}%)`;
      } else {
        usage = "no model";
      }
      const suffix = " | " + theme.fg("dim", usage);
      const cwd = truncateToWidth(theme.bg("customMessageBg", theme.fg("accent", ctx.cwd)), Math.max(0, width - visibleWidth(suffix)));
      const lines = [truncateToWidth(cwd + suffix, width)];
      const statuses = [...footerData.getExtensionStatuses().values()];
      if (statuses.length > 0) lines.push(truncateToWidth(statuses.join(" │ "), width));
      return lines;
    },
  }));
}

function formatTokens(n: number): string {
  if (n < 1_000) return String(n);
  if (n < 1_000_000) return `${Math.round(n / 1_000)}k`;
  const millions = n / 1_000_000;
  return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}m`;
}
