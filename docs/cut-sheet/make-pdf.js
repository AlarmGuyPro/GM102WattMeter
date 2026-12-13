// Rebuilds the cut sheet PDF from cut-sheet.html: node docs/cut-sheet/make-pdf.js
// Needs Playwright and the Inter and JetBrains Mono fonts installed.
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.join(__dirname, 'cut-sheet.html'));
  await page.waitForTimeout(800);
  await page.pdf({ path: path.join(__dirname, 'GM102-WattMeter-1.0-cut-sheet.pdf'), format: 'Letter',
    printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await browser.close();
})();
