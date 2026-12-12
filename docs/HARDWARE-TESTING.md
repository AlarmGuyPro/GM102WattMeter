# Checking the app against a real GM-102

The app was built from the manual and tested with the simulator. These points aren't covered by the
manual and need a real meter to confirm.

## Open questions

1. **What ends each status string.** The parser doesn't depend on it (it finds each field by its tag
   and fixed width), but it's good to know. Capture: connect, then look at the raw bytes (see below).
2. **How often the meter sends.** The footer shows "Updates N/s".
3. **Whether commands need a terminator** (CR, LF, or nothing). The app sends the bare 3 or 4 bytes,
   as the manual shows (`MT1`). If settings don't change on the meter, try adding a CR in
   `Gm102Commands.Encode`.
4. **The Digital meter face code.** The manual's protocol table lists MT 0 (needle) and 1 (bar graphs) only, but firmware 1.1.x+ has a Digital face. The app assumes `MT2`. Put the meter on Digital and check the app still reads it.
5. **Whether `DE` can be set remotely.** The manual says "the first eight parameters" can be changed,
   but that sentence seems to predate the DE field. The app offers it; check that it works.
6. **Power field padding.** The app accepts zero-padded (`0012.3`) and space-padded (`  12.3`) values.
7. **DTR/RTS.** The app opens the port with DTR on and RTS off. On the ESP32-S3, the wrong DTR/RTS
   combination can reset the chip. If the meter restarts when the app connects, this is why.

## Test steps

1. Plug in the meter and start the app. The port should be listed (COMx, `/dev/ttyACM0` or
   `/dev/cu.usbmodem…`).
2. Connect. The status pill goes green and readings appear within a second.
3. Key the transmitter into a dummy load: forward matches the meter's own display, SWR near 1.0.
4. Open meter settings (gear) and change each setting. The meter's display should follow, and the
   setting should stay selected in the app (it's confirmed by the meter's next status string).
5. Unplug the USB cable: the app shows an error and retries every 2 seconds. Plug it back in: it
   reconnects by itself.
6. Close and reopen the app: it reconnects to the same port.

## Capturing raw bytes

Linux or macOS:

```sh
stty -F /dev/ttyACM0 raw 115200 && timeout 2 cat /dev/ttyACM0 | xxd | head -20     # macOS: stty -f
```

Windows: any serial terminal that can show hex (for example RealTerm), on the meter's COM port.
