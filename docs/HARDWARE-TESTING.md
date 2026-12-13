# Checking the app against a real GM-102

The app was built from the manual and tested with the simulator. These points aren't covered by the
manual and need a real meter to confirm.

## Confirmed on a real meter

From a 23 minute run on Windows 11 (39,928 status strings, no bytes discarded):

- Each status string ends with CR LF.
- The meter sends about 30 status strings a second.
- Power values are padded with spaces (`PF   0.0PR   0.1`).
- The meter shows up as "USB Serial Device" with USB ID 239A:8113.

## Open questions

Items 1, 2 and 6 below are answered above and are kept for reference.

1. **What ends each status string.** The parser doesn't depend on it (it finds each field by its tag
   and fixed width), but it's good to know. On the Debug page, tick **Hex** in the traffic log and
   look at the end of each received line.
2. **How often the meter sends.** The footer shows "Updates N/s", and the traffic log has timestamps.
3. **Whether commands need a terminator** (CR, LF, or nothing). The app sends the bare 3 or 4 bytes,
   as the manual shows (`MT1`). On the Debug page, send `MT1` with **No line ending**, then with
   **CR**, and watch the meter's face. If only CR works, `Gm102Commands.Encode` needs a CR.
4. **The Digital meter face code.** The manual's protocol table lists MT 0 (needle) and 1 (bar graphs) only, but firmware 1.1.x+ has a Digital face. The app assumes `MT2`. Put the meter on Digital and check the app still reads it.
5. **Whether `DE` can be set remotely.** The manual says "the first eight parameters" can be changed,
   but that sentence seems to predate the DE field. The app offers it; check that it works.
6. **Power field padding.** The app accepts zero-padded (`0012.3`) and space-padded (`  12.3`) values.
7. **DTR/RTS.** The app opens the port with DTR and RTS both on. Up to 0.9.0-beta.2 it used DTR on
   and RTS off, and on Windows closing the app then made the meter drop off USB until it was power
   cycled: that open and close sequence is the one the board's Arduino USB code treats as "restart
   into the firmware loader". Beta 3 keeps RTS on so the sequence can't complete. Confirmed fixed on a real
   meter with beta 3: after closing and reopening the app, the port was still there.

## Test steps

1. Plug in the meter and start the app. The port should be listed (COMx, `/dev/ttyACM0` or
   `/dev/cu.usbmodem…`) and marked GM-102. **Auto-detect** should find it too.
2. Connect. The status pill goes green and readings appear within a second.
3. Key the transmitter into a dummy load: forward matches the meter's own display, SWR near 1.0.
4. Open meter settings (gear) and change each setting. The meter's display should follow, and the
   setting should stay selected in the app (it's confirmed by the meter's next status string).
5. Unplug the USB cable: the app shows an error and retries every 2 seconds. Plug it back in: it
   reconnects by itself.
6. Close and reopen the app: it reconnects to the same port.
7. If anything misbehaves, open the Debug page and click **Save diagnostics zip**. It goes to your
   Downloads folder and has the traffic log, app log, ports and settings.

## Capturing raw bytes without the app

Linux or macOS:

```sh
stty -F /dev/ttyACM0 raw 115200 && timeout 2 cat /dev/ttyACM0 | xxd | head -20     # macOS: stty -f
```

Windows: any serial terminal that can show hex (for example RealTerm), on the meter's COM port.
