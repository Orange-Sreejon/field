# Field

A small, quiet browser for Windows. One field, a column of tabs, and the page. There is no toolbar, no start page, no account, no suggestions feed — you type an address or a few words, press Return, and you are there.

Field is the Windows answer to [Search](https://github.com/driceroland/Search), a browser for the Mac by [Office Commun](https://officecommun.com). That app is 205,000 lines of native Swift on AppKit and WebKit, which cannot be compiled or ported to Windows. Field is an independent implementation of the same idea on Electron and Chromium: it shares no code with Search, only the intent. Search is MIT licensed, © 2026 Office Commun.

## What it does

- **One field.** An address goes there; words search with DuckDuckGo. It completes from your own history, and it shows nothing from the network until you press Return.
- **Tabs down the left.** Favicons, drag to reorder, middle-click to close. Your open tabs come back on the next launch.
- **Ads and trackers, stopped early.** Known advertising and tracking hosts are cancelled before the request leaves the machine, so there is nothing to download and nothing to draw. It is on by default; click the switch at the bottom of the tab column to turn it off for one site, and it stays off there. The list is a curated set of hostnames (`src/blocker.js`), not a copy of a public filter list — small, readable, and with no other project's licence attached.
- **Nothing else.** No toolbar, no bookmarks bar, no telemetry. History and session live in the app's own profile on your PC.

## Running it

Requires [Node.js](https://nodejs.org) 18 or later.

```
npm install
npm start
```

## Keys

| | |
|---|---|
| `Ctrl+L` | Focus the field |
| `Ctrl+T` | New tab |
| `Ctrl+W` | Close tab |
| `Ctrl+Shift+T` | Reopen closed tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+R` | Reload |
| `Alt+←` / `Alt+→` | Back / forward |
| `Ctrl+Shift+I` | Page developer tools |

## Size

About 100 MB installed, against Search's 14 MB. That difference is the platform: Search borrows the WebKit already built into macOS, while Windows has no system web engine, so Field carries Chromium with it.

## Not in it yet

Reading mode, picture-in-picture, saved passwords, extensions and sync — each is a Windows-native feature still to be built, not a port of the Mac code.
