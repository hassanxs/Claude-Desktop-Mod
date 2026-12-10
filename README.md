# Claude Desktop Mod: Usage Bar

An unofficial mod that adds a usage bar above the message box in Claude Code,
including the Code tab of the Claude desktop app. It is not made or endorsed by
Anthropic.

```text
📁 Demo Project   🌿 main · 4 files +120 −35     session 1h 5m · 12 prompts · est. $3.20   Compact  ⚙
🧠 Context  ━━━━━━────────  31%  312k / 1M
🕔 5-hour  ━━────────  13%  resets in 2h 37m     📅 Weekly  ━━━━━━────  59%  resets in 9h 37m
⚡ Working 1m 12s · Running: PowerShell · 4 tools used
```

## Features

- **Usage:** context, 5-hour and weekly limits, reset times, a limit forecast,
  estimated costs, a context breakdown and up to 14 days of history.
- **Work:** a live turn timer, the current tool, tool totals, and the length,
  model and cache use of recent turns.
- **Agents:** a row for each active agent, with its time, tokens, model, token
  graph, estimated cost and progress.
- **Git:** branch, changes and unpublished commits.
- **PC:** CPU, GPU, GPU memory, GPU temperature, RAM and disks as bars, each with
  its own icon. They have their own colors and levels, green, yellow and red by
  default. Show the project's drive, every drive, or the drives you choose.
- **Alerts:** in-app pop-ups, and on Windows, notifications, sounds and speech.
  CPU, GPU, GPU memory and RAM can beep once at one level and twice at a higher
  one. Each level is yours to set.
- **Saved prompts:** one click puts a prompt in the message box. It is never sent
  for you.
- **Settings:** click **⚙** to choose what is shown. There are presets, color
  themes, custom icons and labels, row order and a compact view.

Items appear only when they have something to show. Most extras are off until
you turn them on.

## Install

At the prompt of a Claude Code terminal session:

```text
/plugin install usage-bar --marketplace hassanxs/Claude-Desktop-Mod
```

Or from a shell:

```text
claude plugin install usage-bar --marketplace hassanxs/Claude-Desktop-Mod
```

In the desktop app, click **+** next to the prompt box, then **Plugins**. Choose
**Add marketplace**, enter `hassanxs/Claude-Desktop-Mod`, then choose **Add
plugin**.

## Use

Click **⚙** on the bar, or type `/usage-bar`. Type `/usage-bar help` to see every
command.

## Requirements

- A version of Claude Code that supports mods. Mods are in early access, so an
  update may break this one. It was built and tested with version 2.1.330.
- Limits need a Claude subscription, and appear after Claude's first response.
- GPU details need an NVIDIA GPU and `nvidia-smi`.
- CPU, RAM, disk, notifications, sounds, speech and beeps need Windows.

## Privacy

- The mod makes no web requests and never asks Claude for anything. Its command
  replies are not sent to Claude.
- Settings, history, project names and saved prompts are kept as plain text in
  Claude Code's folder on your computer. Do not save passwords or keys as prompts.
- It runs read-only Git commands in trusted folders. It also runs `nvidia-smi` and
  Windows PowerShell, but only for features you turn on or test.
- Notifications and speech can include project names or agents' task names.
- Costs are Claude Code's estimates, not your bill.

## Development

The mod is in [`usage-bar`](usage-bar). Check and test it with:

```text
claude plugin validate usage-bar
claude plugin test usage-bar
```

To run it from a copy of this repository:

```text
claude --plugin-dir usage-bar
```

[`tools`](tools) has scripts that check types, check that every setting is used,
and recreate the sounds. The type check needs the types Claude Code adds to
`usage-bar/.claude-plugin/types` when it loads the mod. They are left out of this
repository because they can list the tools connected to your own account.

## License

[MIT](LICENSE)
