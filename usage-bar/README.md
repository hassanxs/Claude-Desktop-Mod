# Usage Bar

An unofficial mod that adds a usage bar above the message box in Claude Code,
including the Code tab of the Claude desktop app. It is not made or endorsed by
Anthropic. Source, issues and license:
[github.com/hassanxs/Claude-Desktop-Mod](https://github.com/hassanxs/Claude-Desktop-Mod).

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
  its own icon, colors and levels.
- **Alerts:** in-app pop-ups, and on Windows, notifications, sounds, speech and
  beeps.
- **Saved prompts:** one click puts a prompt in the message box. It is never sent
  for you.
- **Settings:** click **⚙** on the bar, or type `/usage-bar`. Type
  `/usage-bar help` to see every command.

Items appear only when they have something to show. Most extras are off until
you turn them on.

## Install

At the prompt of a Claude Code terminal session:

```text
/plugin install usage-bar --marketplace hassanxs/Claude-Desktop-Mod
```

## Requirements

- A version of Claude Code that supports mods. It was built with version
  2.1.330 and last tested with 2.1.341.
- Limits need a Claude subscription, and appear after Claude's first response.
- GPU details need an NVIDIA GPU and `nvidia-smi`.
- CPU, RAM, disk, notifications, sounds, speech and beeps need Windows.

## What the mod sends, and where

**Nothing leaves your computer.** The mod makes no web requests, opens no
network connections, and never asks Claude for anything. Its replies to
`/usage-bar` are shown to you only and are not sent to Claude.

What it does put somewhere, all on your own computer:

| Where | What | When |
|---|---|---|
| The bar and its two panels | Usage, limits, costs, turns, tools, agents, Git and PC readings | Always, for the items you have on |
| Claude Code's mod store (`.claude/plugins/store`) | Its settings, 14 days of usage history, project names, last limits, last PC readings and beeps, and your saved prompts, as plain text | When they change |
| Windows notifications (through `powershell.exe`) | A short message, such as a limit or budget alert, which can name a project or an agent's task | Only if you turn notifications on, or test one |
| Windows speech (through `powershell.exe`) | The same short messages, spoken | Only if you turn speech on, or test it |
| Your speakers (through `powershell.exe`) | The mod's own `sounds/chime.wav` and `sounds/beep.wav` | Only if you turn sounds or beeps on, or test them |
| Your clipboard | A project path, or a saved prompt set to **Copy** | Only when you click it |
| Your cursor in the message box | A saved prompt set to **Put in message box** | Only when you click it. It is never sent. |

Do not save passwords or keys as prompts: they are kept as plain text.

## Which programs it runs, and why

Every command is written out in full in [`hooks/register.tsx`](hooks/register.tsx).
None is put together from text. PowerShell always runs as
`powershell.exe -NoProfile -NonInteractive -Command` with a fixed script. The few values a command needs (the words to
speak or show, the voice, the volume, the number of beeps) are passed beside it
as environment variables named `USAGE_BAR_*`, and the scripts read them from
there.

| Program | Why | When it runs | Exactly what it runs |
|---|---|---|---|
| `git` | To count changed files and lines and unpublished commits | Only if Git items are on: when a session starts, once a minute, after each turn, and when you change a setting. Only in the folder the session works in, which Claude Code has you trust first. | `git --no-optional-locks -c core.fsmonitor=false -c core.untrackedCache=false` followed by one of: `status --porcelain=v1 -z --no-renames --ignore-submodules=all`; `diff --no-ext-diff --no-textconv --ignore-submodules=all --numstat HEAD`; `rev-list --count HEAD --not --remotes`. All three only read. |
| `nvidia-smi` | To read the GPU's load, memory and temperature | Only if GPU items or GPU beeps are on, as often as **Check every** says | `nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits` |
| `powershell.exe` | To read CPU, RAM and disk use, which Windows gives only through PowerShell | Only if CPU, RAM or disk items or beeps are on, as often as **Check every** says | A fixed script that reads RAM with `Get-CimInstance Win32_OperatingSystem`, CPU with `Win32_PerfFormattedData_PerfOS_Processor`, and fixed drives with `[IO.DriveInfo]::GetDrives()`, and prints the numbers. |
| `powershell.exe` | To play a sound, speak, or show a Windows notification | Only if a sound, beep, spoken message or notification is on and due, or you test one | A fixed script that plays the mod's own `sounds/*.wav` with `System.Media.SoundPlayer`, speaks with `System.Speech`, or shows a notification with `System.Windows.Forms.NotifyIcon`. |

Nothing else is run. Nothing is downloaded or installed.

## What it reads

- The figures Claude Code gives mods: usage, limits, the cost estimate, the
  context window, turns, tool names, and agents' task names and progress.
- Your Git branch, from the `.git` folder's own files (`HEAD`, and for a
  worktree the `.git` file and `commondir`).
- Its own saved settings and data in Claude Code's mod store.

It reads no passwords, keys, tokens or credentials, and no other files.

## What each hook does

The mod has one hooks module, [`hooks/register.tsx`](hooks/register.tsx),
listed in [`hooks/hooks.json`](hooks/hooks.json). It hooks these events:

| Event | What the mod does with it |
|---|---|
| `session.start` | Loads its settings, adds the `/usage-bar` command and starts its timers. |
| `session.measure` | Keeps the latest usage and limits, and gives the limit and budget alerts. |
| `prompt.submit` | Redraws the bar once a prompt is sent. It never reads or changes the prompt. |
| `turn.start`, `turn.complete` | Times each turn and counts its tokens and cost. It never changes an answer. |
| `tool.call` | Counts tools and failed tools while one runs. It passes every call on unchanged and never refuses one. |
| `command.run` | Answers `/usage-bar` only. Its answer is for you alone and is not sent to Claude. |
| `ui.render` | Draws the bar above the message box, and its settings and details panels. |
| `ui.close` | Notices when the details panel closes. |

## License

MIT. See the
[license](https://github.com/hassanxs/Claude-Desktop-Mod/blob/main/LICENSE).
