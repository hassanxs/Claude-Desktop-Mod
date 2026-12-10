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
  update may break this one. It was built with version 2.1.330 and last tested
  with 2.1.341.
- Limits need a Claude subscription, and appear after Claude's first response.
- GPU details need an NVIDIA GPU and `nvidia-smi`.
- CPU, RAM, disk, notifications, sounds, speech and beeps need Windows.

## Privacy

- The mod makes no web requests and never asks Claude for anything. Its command
  replies are not sent to Claude.
- Settings, history, project names and saved prompts are kept as plain text in
  Claude Code's folder on your computer. Do not save passwords or keys as prompts.
- It runs read-only Git commands only in the folder a session works in. It also
  runs `nvidia-smi` and Windows PowerShell, but only for features you turn on or
  test. Each is listed below.
- Notifications and speech can include project names or agents' task names.
- Costs are Claude Code's estimates, not your bill.

## What the mod runs, reads and sends

Every command is written in full in
[`usage-bar/hooks/register.tsx`](usage-bar/hooks/register.tsx). None is put
together from text: the few values a command needs are passed beside it, as
environment variables named `USAGE_BAR_*`.

| Program | When it runs | What it does |
|---|---|---|
| `git` | Git items are on: when a session starts, once a minute, after each turn, and when you change a setting | `status --porcelain`, `diff --numstat HEAD` and `rev-list --count HEAD --not --remotes`, to count changed files and lines and unpublished commits. Read-only, and only in the folder the session works in, which Claude Code has you trust first. It runs with `--no-optional-locks`, `core.fsmonitor=false` and `core.untrackedCache=false`, and the diff with `--no-ext-diff` and `--no-textconv`. |
| `nvidia-smi` | GPU items or GPU beeps are on, as often as **Check every** says | `--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu`, to read the GPU. |
| `powershell.exe` | CPU, RAM or disk items or beeps are on, as often as **Check every** says | Reads RAM with `Get-CimInstance Win32_OperatingSystem`, CPU with `Win32_PerfFormattedData_PerfOS_Processor`, and fixed drives with `[IO.DriveInfo]::GetDrives()`. |
| `powershell.exe` | A sound, beep, spoken message or notification is turned on and due, or you test one | Plays the mod's own `sounds/*.wav` with `System.Media.SoundPlayer`, speaks with `System.Speech`, or shows a Windows notification with `System.Windows.Forms.NotifyIcon`. The words, voice, volume and number of beeps are passed as environment variables. |

**What it reads:** the figures Claude Code gives mods (usage, limits, the cost
estimate, the context window, turns, tool names, agents' task names and progress),
your Git branch from the `.git` folder's own files (`HEAD`, and for a worktree
the `.git` file and `commondir`), and its own saved settings. It reads no
passwords, keys or tokens, and no other files.

**Where anything goes:** only to your screen and your own computer. The bar and
its panels show it. Windows notifications and speech say the short messages
above, which can name a project or an agent's task. **Copy path** and a saved
prompt set to **Copy** put text on your clipboard. A saved prompt set to **Put in
message box** puts its text at your cursor, and never sends it. Its settings,
history, project names and saved prompts are kept in Claude Code's own folder,
`.claude/plugins/store`. Nothing goes over the network, and nothing is sent to
Claude.

**The events it hooks**, and why:

| Event | What the mod does with it |
|---|---|
| `session.start` | Loads its settings, adds the `/usage-bar` command and starts its timers. |
| `session.measure` | Keeps the latest usage and limits, and gives the limit and budget alerts. |
| `prompt.submit`, `turn.start`, `turn.complete` | Times each turn and counts its tokens and cost. It never changes a prompt or an answer. |
| `tool.call` | Counts tools and failed tools while one runs. It passes every call on unchanged and never refuses one. |
| `command.run` | Answers `/usage-bar` only. Its answer is for you alone and is not sent to Claude. |
| `ui.render`, `ui.close` | Draws the bar and its two panels, and notices when the details panel closes. |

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
and recreate the sounds and the icon. The type check needs the types Claude Code adds to
`usage-bar/.claude-plugin/types` when it loads the mod. They are left out of this
repository because they can list the tools connected to your own account.

## License

[MIT](LICENSE)
