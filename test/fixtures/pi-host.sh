#!/bin/sh
# Scripted UI checks must not receive automatic update or catalog notifications.
export PI_OFFLINE=1
if [ -n "${STEREO_VIEW_TEST_SESSION:-}" ]; then
  exec "${PI_COMMAND:-pi}" --tui-mode "${STEREO_VIEW_TUI_MODE:-fullscreen}" --session "$STEREO_VIEW_TEST_SESSION" "$@"
fi
exec "${PI_COMMAND:-pi}" --tui-mode "${STEREO_VIEW_TUI_MODE:-fullscreen}" "$@"
