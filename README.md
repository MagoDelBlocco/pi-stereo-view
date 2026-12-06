# pi-stereo-view

Splits Pi's fullscreen history into two columns: the conversation on the left, the
agent's work on the right. It mounts by itself, needs no commands, and keeps no
settings.

```
│ hello                                              │ Thought                                  │
│                                                    │ $ curl -s 'https://wttr.in/Bucharest?j1'   │
│ 00:45:04                                           │ Bucharest|☁️|+15°C|64%|1017hPa            │
│ Overcast, 15 °C, dry. Nothing to shelter from.     │ Took 0.4s                                  │
```

## Install

```
pi install npm:pi-stereo-view
```

Or, from a checkout, load it into one run:

```
pi -e /path/to/stereo-view/index.ts
```

## What it does

- **Two columns, 60 and 40.** Conversation keeps what the user said and what the
  model answered. Activity keeps thinking, tool calls and their output. Pi's
  opening block stays with the conversation; the input dock stays full width below
  both.
- **The wheel scrolls the column under the pointer.** Scrolling one column never
  moves the other, however far the pointer's column has left to go.
- **Clicking a column gives it the keyboard.** `PageUp` and `PageDown` then page
  that column. This follows Pi's own keybindings, so a remap still works.
- **Select and copy work in either column**, and return the text unstyled, as Pi
  copied it.
- **Clocks mark each moment.** Each answer opens with the moment its message
  carries, to the second, and the work it asked for shares that moment. `--:--:--`
  means the message holds no moment. Times are local. The row a clock sits on is
  banded across the full width of its column with a tint of the clock's own colour,
  stepped off the theme's surface so it reads on a light theme and a dark one, and
  copied out plain. A blank row, carrying no band, sits above and below it.
- **Where the agent ended its part is marked.** A row reading `Agent turn
  completed` stands where the run settled and the screen came back to you, in both
  columns, on a band of the same make as a clock's and with the same room around
  it. A run you took back with Escape is not claimed as completed.
- **Finished thinking folds.** A thought the model moved on from reads `Thought`;
  a click opens it and it stays open. A thought still arriving is never folded.
- **Compact session footer.** The footer shows the working directory and numeric
  context usage with a percentage on one line, separated by ` | `, with statuses from other
  extensions below. It omits the context bar and
  token-speed counter.

## Requirements and fallback

The split needs Pi's fullscreen mode (`tuiMode: "fullscreen"`, the default) and a
terminal at least 53 columns wide. Anything else leaves Pi's own combined history
in place, with one warning, and nothing else changes. Recognising Pi's layout is
checked before it is used: a Pi that rearranges its tree falls back rather than
drawing a broken split.

## Development

```
npm run check      # typecheck against the installed pi typings, then tests
npm test           # tests
npm run profile    # render cost on a long session, beside unsplit Pi
```

Tests run against real Pi in a real terminal for anything involving geometry,
mouse or keyboard, and assert what is legible on a captured frame. They are known
to bite: each fix was verified by removing it and watching the suite fail.

The profile reports a full redraw and a pass with every cache dropped, on a session
of 21 blocks and 338 content rows at 120 columns. Measured on the machine this was
written on: about 3 ms per redraw against Pi's 0.3 ms cached frame, and about 9 ms
against Pi's 2 ms when every cache is dropped — two columns reading the same
transcript. The split renders the work column and the conversation column from one
read of Pi's tree, and writes nothing.

Timestamp inheritance for tool blocks is computed in one forward pass over the
transcript, so long runs of work add linear projection work to each redraw.

Both were found this way and cost roughly a third of the redraw: Pi's `HStack`
renders every child at the full width to discover intrinsic widths before rendering
them at their real widths, which for a scroll view composes the whole projection a
second time, at a second width. `HistoryColumns` keeps `HStack` and replaces only
that measurement pass with the arithmetic the layout already knows.

## Not configured, and will not be

No commands, no shortcuts, no settings file, no environment variables, no
dependencies beyond Pi itself. The split is either appropriate for the terminal you
have or Pi's own history is shown.

MIT licensed.
