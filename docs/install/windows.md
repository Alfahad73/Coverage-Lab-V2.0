# Windows 10 and 11

[All guides](README.md) · [العربية](windows-AR.md)

## Before you start

- 64-bit Windows.
- [Node.js](https://nodejs.org/) LTS, version 22.18 or later. In a terminal: `winget install --id OpenJS.NodeJS.LTS -e --source winget`. npm comes with it. The installer's extra "tools for native modules" aren't needed.
- Nothing else: no Python, no compiler, no database.

## Install

1. Extract the package, or the source ZIP, into a new folder such as `C:\Coverage-Lab`. Don't run it from inside the ZIP.
2. Open `Install-Coverage-Lab.cmd`. If Node.js is missing, it offers to install it with winget; afterwards, open the file again.
3. Choose the language, and press Enter to keep the suggested data folder.
4. Open `Start-Coverage-Lab.cmd`. The page opens at http://127.0.0.1:8505/.

If Windows warns that the file came from the internet, right-click the ZIP before extracting, choose **Properties**, tick **Unblock**, then extract again.

The same from a terminal:

```powershell
node tools/setup.mjs
node control.mjs start
```

## Everyday use

| | |
|---|---|
| Start | `Start-Coverage-Lab.cmd` |
| Stop, saving everything | `Stop-Coverage-Lab.cmd` |
| Check that it's healthy | `Health-Coverage-Lab.cmd` |
| Start when you sign in | `powershell -ExecutionPolicy Bypass -File tools\Startup.ps1 -Action Enable` |
| Stop doing that | the same with `-Action Disable` |

Closing the browser doesn't stop recording. Sleep does: set the PC not to sleep while plugged in.

## Update

1. Open `Stop-Coverage-Lab.cmd`, then make a [backup](../../tools/Backup.md).
2. Extract the new version over the same folder. Your data and settings aren't part of the package, so they stay.
3. Source copies only: in `coverage-lab`, run `npm ci --ignore-scripts` and `npm run build`.
4. Open `Start-Coverage-Lab.cmd`.

## Other devices

On Windows the page opens on this PC only. To open it from a phone or another PC, use [Linux](linux.md), a [Raspberry Pi](raspberry-pi.md) or [Docker](docker.md), which set up HTTPS and a password.

## Remove

Stop it, turn off starting at sign-in, then delete the folder. That deletes the recordings too, unless you chose a data folder elsewhere.

## Problems

- **"requires Node.js"**: close every terminal window after installing Node.js and try again.
- **Port in use**: something else uses 8505, often a second copy. Stop it first.
- **It doesn't start**: read `coverage-lab\data\session.log`.
- **The test can't reach the receiver**: open `http://<receiver IP>/tar1090/` in the browser. If that fails too, the problem is the network or the receiver.
