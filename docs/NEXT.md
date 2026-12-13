# Where things stand

Last updated 2026-12-13, after 0.9.0-beta.3.

## Released

- `v0.9.0-beta.3` is the current pre-release. Morgan is running it on Windows 11 with a real GM-102
  on COM13 for a day or two, then will send a diagnostics zip.
- Confirmed on the real meter: reading (about 30 status strings a second, CR LF, space-padded power
  values, USB ID 239A:8113), update from inside the app, and the beta 3 fix for the meter dropping
  off USB when the port closes. See `docs/HARDWARE-TESTING.md`.

## Planned for 1.0 (do not build until Morgan says so)

1. **Update installs and restarts by itself.** Windows: download the installer, disconnect the meter
   cleanly, run it with `/VERYSILENT /SUPPRESSMSGBOXES /CURRENTUSER /NORESTART`, exit, and have the
   new version start (an Inno `[Run]` entry without `skipifsilent`, or a relaunch flag). macOS and
   Linux: swap the files and restart.
2. **Keep connection events and sent commands on disk across restarts**, pruned to two days, and
   include them in the diagnostics zip. The in-memory traffic log starts empty after a restart,
   which is why the USB drop could not be diagnosed from the log.
3. Anything that comes out of the multi-day run. In the diagnostics zip look at
   `memory-history.csv`: private memory was flat at about 84 MB over 70 minutes; the page's JS heap
   moved between 3 and 16 MB with a constant DOM, so check that it does not trend upward.

## Still unconfirmed on the real meter

- Whether a setting sent from the app (for example Meter Face) changes the meter, and whether
  commands need a line ending. The app sends the bare tag and value (`MT1`).
- The Digital meter face code (`MT2` is assumed) and whether `DE` can be set.
- By eye on Windows: the taskbar icon, tray icon, tray tooltip and right-click menu. CI only checks
  that the icon is set and that hide and show work.
- The alert tone on real speakers, a real screen reader, and macOS beyond compiling.

## Later

- System tray on macOS; tray icon color on alarm.
- The Zeus community plugin, reusing `GM102.Protocol`, `GM102.Core` and `ui/` (these must stay free
  of P/Invoke; platform calls belong in `GM102.App` only).
- The repo is to be renamed from `GM102WattMete` to `GM102WattMeter`. After the rename, update the
  repo name in `UpdateChecker.cs`, the README links and the installer's URLs.

## How a release is made

1. Bump `Version` in `Directory.Build.props`, commit to `main`, wait for CI to pass.
2. On GitHub, draft a new release with tag `vX.Y.Z` (or `vX.Y.Z-beta.N`, ticked as a pre-release)
   targeting `main`, and publish. The tag starts CI again and the release job attaches the installer
   and zips about five minutes later.
3. If a macOS job sits queued and is cancelled, re-run the failed jobs; the release job runs after.

## Things worth remembering

- **Serial lines.** Open the meter's port with DTR and RTS both on, and never at 1200 baud. DTR on
  with RTS off, then close, restarts the meter's board into its firmware loader (the port vanishes
  until a power cycle). See the comment in `SerialTransport.cs`.
- **Auto-Detect** must not open ports that belong to other USB devices: opening a port raises DTR
  and RTS, which can key a radio.
- `Main` must stay synchronous and `[STAThread]`, with the window created on the main thread, or the
  Windows window is blank.
- Workstation GC plus the housekeeping timer in `MemoryMonitor.cs` keep memory flat; server GC grew
  about 3 MB a minute.
