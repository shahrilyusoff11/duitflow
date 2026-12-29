// Run npx tsx scripts/render-app-icons.tsx after changing the wallet mark.
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { renderToStaticMarkup } from "react-dom/server";
import { BrandMark } from "../src/components/brand-mark";
import { startupImages } from "../src/lib/startup-images";

const mark = renderToStaticMarkup(<BrandMark />);
const font = await readFile("src/app/fonts/bricolage.woff2", "base64");
await mkdir("public/launch", { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(`<style>
    @font-face {font-family:display;src:url(data:font/woff2;base64,${font});font-weight:600 800}
    body {margin:0;background:#ffda66;color:#1e1d19;height:100vh;display:grid;place-content:center;justify-items:center}
    svg {width:var(--size);height:auto;overflow:visible}
    b {font:800 calc(var(--size) * .32) display;letter-spacing:-.04em;margin-top:calc(var(--size) * .1)}
    body:has(b:not([hidden])) {background:#fffbf2}
  </style>${mark}<b>DuitFlow</b>`);
  async function render(path: string, width: number, height: number, size: number) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async ({ size, splash }) => {
      document.body.style.setProperty("--size", size + "px");
      document.querySelector("b")!.hidden = !splash;
      await document.fonts.ready;
    }, { size, splash: width !== height });
    await page.screenshot({ path });
  }
  for (const size of [192, 512]) await render(`public/app-icon-${size}.png`, size, size, size * .85);
  await render("public/app-maskable.png", 512, 512, 324);
  await render("src/app/apple-icon.png", 180, 180, 144);
  for (const { width, height, scale, url } of startupImages) {
    await render("public" + url, width, height, 104 * scale);
  }
} finally {
  await browser.close();
}
