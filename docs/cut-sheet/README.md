# GM-102 Watt Meter 1.0 cut sheet

[GM102-WattMeter-1.0-cut-sheet.pdf](GM102-WattMeter-1.0-cut-sheet.pdf) is a three-page product sheet for 1.0:
features, screenshots, specifications, what is new in 1.0 and what still needs checking on a real meter.

- `cut-sheet.html` is the source. Edit it, then run `node docs/cut-sheet/make-pdf.js` to rebuild the PDF.
- The screenshots in `img/` are the real app (0.9.0-beta.3) running its built-in simulator in Chromium,
  captured at 1000 × 640 at 2× (`--no-window --http-port 5199`). The settings shots are cropped to the
  settings panel. Retake them when the screens change.
- Items marked "New in 1.0" are from the 1.0 list in [../NEXT.md](../NEXT.md) and are not built yet.
  Update the sheet if that list changes.
