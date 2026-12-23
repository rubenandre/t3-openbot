<p align="center">
  <img src="docs/banner.png" alt="T3 OPENBOT in ASCII art, with six fluffy bots sitting on the letters" width="100%">
</p>

<p align="center">
  <b>Talk to your <a href="https://github.com/openbot-hub/openbot">OpenBot</a> agents without leaving <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.</b><br>
  Not a fork. Just a frontend you switch on, and off, from T3 Code's own menu.
</p>

<p align="center">
  <a href="https://x.com/jooszczyk"><img src="docs/follow-x.png" alt="Follow @jooszczyk on X for updates and the build log" height="48"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-you-get">What you get</a> ·
  <a href="#update-or-go-back">Update or go back</a> ·
  <a href="#how-it-works">How it works</a>
</p>

> [!NOTE]
> This is a fork of [MateuszJuszczyk/t3-openbot](https://github.com/MateuszJuszczyk/t3-openbot), where the project comes from. It adds usage rings to the sidebar footer and folders to the tiles, keeps bots in threads off by default, and builds on T3 Code `v0.1.18-nightly.20261221.6587` and OpenBot `v0.94.0`.

## Why

[**T3 Code**](https://github.com/pingdotgg/t3code) is where you run coding agents. [**OpenBot**](https://github.com/openbot-hub/openbot) is where your team of AI agents lives.

I kept switching between the two windows. Now the bots sit in the T3 Code sidebar, right above the threads.

![Bots as sidebar tiles, and picking a T3 Code thread in a bot chat (sample data)](docs/tiles.png)

## What you get

- **Bots as tiles.** Like pinned tabs in Arc. They fill the sidebar at any width, and the names are optional.
- **Folders in the tiles.** Your OpenBot folders as outlined groups, packed into a strip or lined up with the grid. Hover a bot to see its name, role and last message. Pick the layout with the sliders button next to "OpenBot".
- **Only the bots you want to see.** Hide the rest with the sliders button next to "OpenBot".
- **Chats that feel native.** Bot conversations open in T3 Code's own style.
- **Your threads, one `@` away.** Mention a T3 Code thread in a bot chat, even one from another connected machine. The bot gets a link to it. To read the thread, the bot needs T3 Code's tools and access to that machine.
- **Your bots, one `@` away.** Mention a bot in a T3 Code thread and the thread's agent hands it the task, then brings back the answer. *Experimental, off until you turn it on.*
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

Each bot also has its own tabs:

- **Routines.** Give a bot a job for every hour, day or week.
- **Memory.** See what it remembers, and fix or delete it.
- **Skills.** Switch them on and off.
- **Files.** Everything it made or received.
- **Browser.** Watch the page it's working on.

And across all of them:

- **You say yes.** When a bot wants to run a command, you get Allow and Decline right in the chat.
- **One search for every bot.** Plus pinned messages.
- **Up next.** Upcoming routines and running workflows in one place. You can approve, pause or stop a workflow there.
- **Dashboards.** The pages and cards your bots build, with live charts.
- **Email.** Read the server's mail, and reply, sort and send.
- **Marketplace.** Add ready-made agents and skills.
- **Server settings.** OpenBot's own pages for providers, personality, members and permissions.
- **Threads and channels.** Branch, rename or close a thread, attach any file, or dictate a message.

![One search across all bots (sample data)](docs/search.png)

You see the screens your OpenBot server and role allow. Passwords and building workflows stay in OpenBot itself.

> [!NOTE]
> Bots in threads work in threads on the computer that runs the connector, while T3 Code is open. Turn them on with **@ bots in threads** under the sliders button. That adds an `openbot` MCP server to that computer's T3 Code settings, so agents in your threads can give tasks to your bots. Turning it off removes the server again. In a thread you already started, send `/clear` first.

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

![OpenBot agents in T3 Code with the Compact Sidebar theme](docs/screenshot.png)

Open **Settings → Appearance**, choose **Add theme** and pick `themes/t3-code-compact-sidebar.json`. Theme by [Wojciech Sacewicz](https://github.com/wojciechsacewicz).

## How it works

This repo holds only the custom code. `setup.mjs` downloads T3 Code and OpenBot at pinned versions, adds the code below and builds the result.

| Where | What |
| --- | --- |
| `overlay/apps/web/src/openbot/` | sidebar, chat, composer and sign-in |
| `overlay/openbot-embed/` | the connection to OpenBot, built against its source |
| `overlay/scripts/` | connector and build scripts |
| `overlay/docs/t3-openbot/` | [architecture](overlay/docs/t3-openbot/ARCHITECTURE.md) and plan |
| `t3code.patch` | small edits to T3 Code's own files |
| `versions.json` | the T3 Code commit it is built on |

**Want to change something?** Edit and commit in the `t3code` checkout, then copy the result back here with `node export.mjs t3code`. Issues and pull requests are welcome.

## Credits

Forked from [t3-openbot](https://github.com/MateuszJuszczyk/t3-openbot) by [@jooszczyk](https://x.com/jooszczyk). Built on [T3 Code](https://github.com/pingdotgg/t3code) (MIT) and [OpenBot](https://github.com/openbot-hub/openbot) (PolyForm Noncommercial). This is a community project, not an official part of either.

<p align="center">
  Made by <a href="https://x.com/jooszczyk">@jooszczyk</a>. I post every step of the build on X.
</p>
