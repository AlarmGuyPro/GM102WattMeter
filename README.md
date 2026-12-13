# GM-102 Watt Meter

A desktop app for the **GM-102 SWR & Wattmeter** kit. It runs on Windows, macOS and Linux and talks to
the meter over its USB serial port. It shows forward and reflected power, SWR and return loss live,
and lets you change the meter's own settings (meter face, scales, peak hold, screen saver) from the PC.

| Meters | Bar graphs |
|---|---|
| ![Meters](docs/screenshots/meters-light.png) | ![Bar graphs](docs/screenshots/bars-dark.png) |
| **Antique** | **Nixie** |
| ![Antique](docs/screenshots/antique-light.png) | ![Nixie](docs/screenshots/nixie-dark.png) |

- **Four display modes:** modern meters, segmented bar graphs, an antique brass-and-paper meter, and
  nixie tubes.
- **Scales with the window.** The meters always fit the window, large or small. Shrink the window
  and it becomes a compact strip with just forward power and SWR; **Keep the window on top** pins it
  above your logging software. Text and controls can be set from 90% to 200%.
- **SWR alarm.** The window edges pulse yellow above 2.5:1 and red above 3.0:1, with an alert tone
  from the computer. Both levels, the tone and its volume are adjustable (Settings › Alerts). The
  alarm only runs while you transmit, and ignores a single bad sample.
- **Screen reader support.** Every control is labeled and reachable by keyboard. The reading is
  spoken shortly after you key up, alarms are spoken at once, and **R** reads the current values at
  any time. **M** mutes the alert tone. The system's "reduce motion" setting is respected.
- **Light, dark or follow the desktop theme** (one click on the top bar), four color themes, and your own colors for forward,
  reflected and each SWR zone (Settings › Appearance).
- **Minimize to the system tray** (Windows, Settings › Appearance). With it on, minimizing hides
  the window and leaves an icon by the clock that shows forward power and SWR when you point at
  it. Click the icon to bring the window back, or right-click it to exit.
- **Port picking:** ports are listed with their USB details, and the GM-102 (USB ID 239A:8113, or 303A:1001) is
  marked. A port that is plugged in appears by itself within a few seconds. **Auto-Detect** tries
  the likely ports and picks the one that sends meter data. It leaves alone any port that belongs
  to another USB device, such as a radio, so it can't key a transmitter. The app reconnects to the last port on start.
- **Debug page** (bug icon): live status string, a traffic log with one line per status string
  plus everything sent, a box to send raw commands, and the list of serial ports. Connection
  events (opened, closed, errors) are kept separately so they are never pushed out by meter data.
- **Diagnostics zip:** one click saves the traffic log, app log, ports, settings, system details
  and a memory-use history (sampled every 5 minutes, kept across restarts) to your Downloads
  folder, for sending with a problem report. Logs look after themselves: the memory history and
  startup log keep at most two days, and the traffic log holds the last 20,000 lines.
- **Check for Updates** (Settings › About) looks at this repo's releases and downloads the
  installer or zip for your system. Beta builds are offered newer betas; release builds are only
  offered releases.
- Two built-in **simulators** let you try everything with no meter connected. "Simulator (high
  SWR)" steps through 1.5, 2.7 and 3.4:1 so you can see and hear the alarm.

| SWR alarm | Compact strip |
|---|---|
| ![SWR alarm](docs/screenshots/alarm-high.png) | ![Compact strip](docs/screenshots/strip.png) |
| **Alerts settings** | **Debug** |
| ![Alerts settings](docs/screenshots/alerts.png) | ![Debug page](docs/screenshots/debug.png) |

## Running it

**Windows:** download `GM102WattMeter-win-x64-setup.exe` from the latest
[release](../../releases/latest) and run it. It installs for your user with no admin prompt, adds a
Start menu shortcut and an uninstaller, and upgrades an earlier install in place. The build isn't
signed yet, so SmartScreen may ask you to click **More info › Run anyway**.

**macOS and Linux:** download the zip for your system from the latest release, unzip it, and run
`GM102WattMeter`. A plain `GM102WattMeter-win-x64.zip` is there too if you'd rather not install.

Between releases, the same files are under **Actions › Build and test › Artifacts** on the latest
run. Nothing else needs installing; .NET is included.

If the window fails to start, the reason is written to `startup-error.log` in the settings folder
(`%APPDATA%\GM102WattMeter` on Windows). `GM102WattMeter --browser` opens the app in your web
browser instead.

| System | Notes |
|---|---|
| Windows 10/11 | Uses the WebView2 runtime that ships with Windows; the installer tells you if it is missing. The meter shows up as a COM port. |
| macOS | The meter is `/dev/cu.usbmodem…`. The build isn't signed yet, so the first time, right-click the app and choose **Open**. |
| Linux | Needs `libwebkit2gtk-4.1-0` and `libnotify4` (`sudo apt install libwebkit2gtk-4.1-0 libnotify4`). The meter is `/dev/ttyACM0`; add yourself to the `dialout` group to open it. |

Options:

- `--browser` opens the app in your web browser instead of its own window.
- `--no-window` runs only the local server and prints its address.
- `--http-port N` uses a fixed local port (the default picks a free one).

If the app window can't open (for example, WebKitGTK is missing on Linux), the app opens in your web
browser instead. The app only listens on `127.0.0.1`.

## How it's built

```
src/GM102.Protocol   Parses the meter's status string and builds setting commands. Pure C#, no dependencies.
src/GM102.Core       The connection: frames, reconnects, stale detection, simulator. Pure C#.
src/GM102.App        The desktop app: serial port, local HTTP API, Photino window.
ui/                  The React meter panel (esbuild): views, settings, debug page. Uses Zeus design tokens.
tests/               Protocol tests (xUnit).
```

`GM102.Protocol`, `GM102.Core` and the React panel are written to be reused as-is by the Zeus plugin,
which is the next step. They contain no native code, which the Zeus community catalog requires.

### Building from source

You need the .NET 10 SDK and Node.js 22.

```sh
dotnet test                       # protocol tests
dotnet run --project src/GM102.App
```

The first build runs `npm ci` and `npm run build` in `ui/` for you. After changing the UI, run
`npm run build` in `ui/` again.

### Making a release

Push a tag such as `v1.0.0`, or `v0.9.0-beta.1` for a beta (a tag with a suffix is published as a
pre-release), or create a release with a new tag on GitHub's Releases page. CI builds
all four systems, zips them as `GM102WattMeter-<system>.zip`, builds the Windows setup program
(`installer/GM102WattMeter.iss`, Inno Setup) and attaches them to the release. On Windows, CI also
installs the setup program and checks that the app's window loads the UI. The tag sets the app's version, and
the app's update check compares against it. The update check uses the public GitHub API, so it only
finds releases while the repository is public.

Self-contained single-file builds:

```sh
dotnet publish src/GM102.App -c Release -r win-x64     # or linux-x64, osx-arm64, osx-x64
```

## The meter's protocol

From the GM-102 manual (rev 1.6, page 11). The meter keeps sending one 48-character status string:

```
PFxxxx.xPRyyyy.yMTaSFbSRcPIdPTeHPfHTggSShhDEiMSj
```

| Tag | Meaning | Values |
|---|---|---|
| PF / PR | Forward / reflected power | 6 characters, one decimal, watts |
| MT | Meter face | 0 needle, 1 bar graphs, 2 digital (assumed; not in the manual's table) |
| SF / SR | Forward / reflected scale | 0, 1, 2 = 20/200/2000 W (10/100/1000 W on the alternate range) |
| PI | Needle shows | 0 forward, 1 reflected |
| PT | Reading mode | 0 normal, 1 peak hold |
| HP | Peak hold type | 0 hardware, 1 firmware |
| HT | Firmware peak hold time | 00–19 = 100–2000 ms |
| SS | Screen saver | 00–15 seconds, 00 = off |
| DE | Screen saver wakes on | 0 touch or power, 1 touch only |
| MS | Scale range (read-only) | 0 = 20/200/2K, 1 = 10/100/1K |

Every setting except MS can be changed by sending its tag and value, for example `MT1` or `SF2`.
SWR is worked out in the app from forward and reflected power.

See [docs/HARDWARE-TESTING.md](docs/HARDWARE-TESTING.md) for what still needs checking on a real meter.

A three-page product sheet for 1.0 is in [docs/cut-sheet](docs/cut-sheet/GM102-WattMeter-1.0-cut-sheet.pdf).

## License

GPL-2.0-or-later, the same as the KQ4WLR Zeus plugins.
