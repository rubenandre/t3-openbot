<p align="center">
  <img src="docs/banner.png" alt="T3 OPENBOT in ASCII art, with six fluffy bots sitting on the letters" width="100%">
</p>

<p align="center">
  <b>Talk to your <a href="https://github.com/openbot-hub/openbot">OpenBot</a> agents without leaving <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.</b><br>
  They look and work like T3 Code's own threads, in a frontend you switch on and off from its menu.
</p>

<p align="center">
  By <a href="https://github.com/rubenandre">Rúben Silva</a>, inspired by <a href="https://github.com/MateuszJuszczyk/t3-openbot">the original t3-openbot</a> by <a href="https://x.com/jooszczyk">@jooszczyk</a>.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-you-get">What you get</a> ·
  <a href="#update-or-go-back">Update or go back</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#credits">Credits</a>
</p>

## Why

[**T3 Code**](https://github.com/pingdotgg/t3code) is where you run coding agents. [**OpenBot**](https://github.com/openbot-hub/openbot) is where your team of AI agents lives.

This project puts the bots in the T3 Code sidebar, right above the threads. The goal is that a bot chat feels like any other T3 Code thread: the same theme, the same model picker, the same view of the work as it happens.

![Bots as sidebar tiles, and picking a T3 Code thread in a bot chat (sample data)](docs/tiles.png)

## What you get

### Bot chats that feel like T3 Code

- **Your theme.** Backgrounds, message bubbles, fonts and composer follow the T3 Code theme you use.
- **T3 Code's model picker.** Change a bot's model and reasoning level with the picker you already know.
- **Live thinking.** Watch the bot's thoughts and tool steps as they happen.
- **MCP sign-in.** When a bot needs an MCP server that isn't signed in, a card in the chat lets you sign in, if you can manage the OpenBot server.
- **You say yes.** When a bot wants to run a command, you get Allow and Decline right in the chat.
- **Your threads, one `@` away.** Mention a T3 Code thread in a bot chat, even one from another connected machine. The bot gets a link to it. To read the thread, the bot needs T3 Code's tools and access to that machine.
- **Threads and channels.** Branch, rename or close a thread, attach any file, or dictate a message.

### A sidebar you can shape

- **Four layouts.** A list, tiles like pinned tabs in Arc, or tiles with your OpenBot folders, packed into a strip or lined up in a grid. Names under tiles are optional.
- **A closer look on hover.** Hover a tile to see the bot's name, role and last message.
- **One short menu.** The sliders button next to "OpenBot" opens OpenBot's screens, the layouts and the list of bots to show, grouped by folder.
- **Usage rings.** Your provider limits as rings next to the sidebar's footer icons, like in OpenBot: weekly outside, session inside. Hover one for the details and reset times.
- **New bots on the spot.** Create an OpenBot agent from the sidebar.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/usage-rings-dark.png">
    <img src="docs/usage-rings-light.png" alt="Usage rings for Claude, Codex and Cursor beside the sidebar footer icons, with Claude's session and weekly limits open (sample data)" width="500">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/folder-strip-dark.png">
    <img src="docs/folder-strip-light.png" alt="Folder strip: small folders share one row above the other bots (sample data)" width="345">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/folder-grid-dark.png">
    <img src="docs/folder-grid-light.png" alt="Folders in grid: folders line up with full-size tiles (sample data)" width="345">
  </picture>
</p>

### Tabs for every bot

- **Routines.** Give a bot a job for every hour, day or week.
- **Memory.** Search what it remembers, newest first, and fix or delete it.
- **Skills.** Search them, see which need attention, and switch them on and off.
- **Files.** Everything it made or received.
- **Browser.** Watch the page it's working on.

### The rest of OpenBot

- **One search for every bot.** Plus pinned messages.
- **Up next.** Upcoming routines and running workflows in one place. You can approve, pause or stop a workflow there.
- **Dashboards.** The pages and cards your bots build, with live charts.
- **Email.** Read the server's mail, and reply, sort and send.
- **Marketplace.** Add ready-made agents and skills.
- **Server settings.** OpenBot's own pages for providers, personality, members and permissions.

![One search across all bots (sample data)](docs/search.png)

You see the screens your OpenBot server and role allow. Passwords and building workflows stay in OpenBot itself.

### Bots in threads (experimental)

Mention a bot in a T3 Code thread and the thread's agent hands it the task, then brings back the answer. This is off until you turn on **@ bots in threads** under the sliders button.

It works in threads on the computer that runs the connector, while T3 Code is open. Turning it on adds an `openbot` MCP server to that computer's T3 Code settings, and turning it off removes it. In a thread you already started, send `/clear` first.

## Install

You need [T3 Code Desktop](https://t3.codes), [OpenBot](https://github.com/openbot-hub/openbot), macOS or Linux (with systemd), git, Node 26.14 or newer, pnpm 12 and bun 1.4.2 or newer.

**1. Get it and build it**

```sh
git clone https://github.com/rubenandre/t3-openbot.git
cd t3-openbot
node setup.mjs
```

**2. Start the connector.** It's a small local service that links T3 Code to OpenBot. It also starts at every login.

```sh
node t3code/scripts/install-openbot-proxy-agent.mjs
```

**3. Switch it on.** In T3 Code Desktop, choose **View → Use Custom Frontend…** and pick the folder `t3code/apps/web/dist`.

That's it. Your bots are in the sidebar.

> [!NOTE]
> A custom frontend can reach your connected machines and run commands with your permissions. Everything this one adds is in [`overlay/`](overlay) and [`t3code.patch`](t3code.patch), so you can read it first.

## Update or go back

**Update:** pull this repo, delete the old `t3code` folder and run `node setup.mjs` again. Then run `node t3code/scripts/install-openbot-proxy-agent.mjs` to restart the connector, and choose **View → Reload** in T3 Code.

**Go back to stock T3 Code:** switch the frontend back from the **View** menu. To remove the connector too:

```sh
node t3code/scripts/install-openbot-proxy-agent.mjs --uninstall
```

## Optional: the compact look

It works with any T3 Code theme. If you like things quieter, the Compact Sidebar theme shortens thread rows and hides the sidebar buttons you rarely use, along with the conversation minimap.

Open **Settings → Appearance**, choose **Add theme** and pick `themes/t3-code-compact-sidebar.json`. Theme by [Wojciech Sacewicz](https://github.com/wojciechsacewicz).

## How it works

This repo holds only the custom code. `setup.mjs` downloads T3 Code and OpenBot at pinned versions, adds the code below and builds the result. It currently builds on T3 Code `v0.1.18-nightly.20261221.6587` and OpenBot `v0.94.0`.

| Where | What |
| --- | --- |
| `overlay/apps/web/src/openbot/` | sidebar, chats, model picker, bot tabs and OpenBot screens |
| `overlay/openbot-embed/` | the connection to OpenBot, built against its source |
| `overlay/scripts/` | connector and build scripts |
| `overlay/docs/t3-openbot/` | [architecture](overlay/docs/t3-openbot/ARCHITECTURE.md) and plan |
| `t3code.patch` | small edits to T3 Code's own files |
| `versions.json` | the T3 Code commit it is built on |

**Want to change something?** Edit and commit in the `t3code` checkout, then copy the result back here with `node export.mjs t3code`. Issues and pull requests are welcome.

## Credits

Made by [Rúben Silva](https://github.com/rubenandre).

Inspired by [t3-openbot](https://github.com/MateuszJuszczyk/t3-openbot) by Mateusz Juszczyk ([@jooszczyk](https://x.com/jooszczyk)). This repo began as a fork of it and still builds on its code, including work by its contributors.

Built on [T3 Code](https://github.com/pingdotgg/t3code) (MIT) and [OpenBot](https://github.com/openbot-hub/openbot) (PolyForm Noncommercial). This is a community project, not an official part of either.
