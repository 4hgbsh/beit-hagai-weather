// בונה את תיקיית האתר _site (רץ בענן של GitHub, לא בבית).
// 1. מעתיק את index.html
// 2. מוריד את קובצי הגופן Rubik (רישיון פתוח OFL) כדי שהאתר לא יפנה ל-Google
// 3. מצלם preview.png (התצוגה המקדימה בוואטסאפ) ו-icon.png (סמל למסך הבית)
// 4. מצלם media/today.png ומקליט media/today.mp4 עם התחזית האמיתית של היום
// כל שלב שנכשל מדולג, והאתר עצמו עולה בכל מקרה.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";

const OUT = "_site";
fs.mkdirSync(path.join(OUT, "fonts"), { recursive: true });
fs.mkdirSync(path.join(OUT, "media"), { recursive: true });
fs.copyFileSync("index.html", path.join(OUT, "index.html"));

const step = async (name, fn) => {
  try { await fn(); console.log("✔", name); }
  catch (e) { console.log("✘", name, "–", e.message); }
};

/* ---------- 2. גופן ---------- */
const FONTS = {
  "rubik-hebrew.woff2": "https://fonts.gstatic.com/s/rubik/v31/iJWKBXyIfDnIV7nDrXyi0A.woff2",
  "rubik-latin.woff2":  "https://fonts.gstatic.com/s/rubik/v31/iJWKBXyIfDnIV7nBrXw.woff2",
};
for (const [file, url] of Object.entries(FONTS)) {
  await step(`גופן ${file}`, async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!(res.headers.get("content-type") || "").includes("font/woff2")) throw new Error("לא קובץ גופן");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 200_000) throw new Error("קובץ גדול מהצפוי");
    fs.writeFileSync(path.join(OUT, "fonts", file), buf);
  });
}

/* ---------- 3-4. צילומים ---------- */
let pw = null;
try { pw = await import("playwright"); } catch { console.log("✘ Playwright לא זמין – מדלגים על צילומים"); }

if (pw) {
  // שרת קטן ומקומי (רק בתוך הענן) כדי שהדפדפן יטען את האתר עם הגופנים
  const TYPES = { ".html":"text/html; charset=utf-8", ".woff2":"font/woff2", ".png":"image/png", ".mp4":"video/mp4" };
  const server = http.createServer((req, res) => {
    const p = path.join(OUT, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
    if (!p.startsWith(OUT) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" });
    fs.createReadStream(p).pipe(res);
  }).listen(8765);
  const BASE = "http://localhost:8765/index.html";
  const browser = await pw.chromium.launch();
  const ctxOpts = { locale: "he-IL", timezoneId: "Asia/Jerusalem" };

  // נתוני דוגמה ליום נעים, בשביל תמונת התצוגה המקדימה הקבועה
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const tomorrow = new Date(Date.parse(today + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
  const times = [today, tomorrow].flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`));
  const fill = v => times.map(() => v);
  const SAMPLE = {
    daily: { time: [today, tomorrow], temperature_2m_max: [26, 26], temperature_2m_min: [20, 20] },
    hourly: { time: times, temperature_2m: fill(24), apparent_temperature: fill(24), precipitation_probability: fill(0),
              weather_code: fill(1), wind_speed_10m: fill(10), uv_index: fill(4) },
  };

  await step("preview.png (תצוגה מקדימה)", async () => {
    const ctx = await browser.newContext({ ...ctxOpts, viewport: { width: 600, height: 315 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.addInitScript(d => { window.PRELOADED = d; window.TEST_HOUR = 8; }, SAMPLE);
    await page.goto(BASE + "?video=preview");
    await page.waitForSelector(".scene");
    await page.addStyleTag({ content: `
      html.video body{zoom:1} body{min-height:0}
      main{max-width:none;width:600px;height:315px;padding:16px;justify-content:center}
      main>.card:not(:first-child),.again,.foot{display:none!important}
      main>.card:first-child{display:grid;grid-template-columns:1fr 1.15fr;gap:14px;align-items:center;animation:none;opacity:1;transform:none}
      .scene{margin:0} .date,.range{display:none} .hero .big-icon{width:70px;height:70px}
      .hello{font-size:32px} .mood{font-size:17px;color:#6c7a96}` });
    await page.evaluate(() => {
      document.querySelector(".hello").textContent = "מה לובשים היום?";
      document.querySelector(".mood").textContent = "📍 בית חגי · מזג אוויר ובגדים לילדים";
    });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(OUT, "preview.png") });
    await ctx.close();
  });

  await step("icon.png (סמל למסך הבית)", async () => {
    const ctx = await browser.newContext({ ...ctxOpts, viewport: { width: 180, height: 180 } });
    const page = await ctx.newPage();
    await page.setContent(`<body style="margin:0;background:linear-gradient(#7cc6fe,#cfe9ff);display:grid;place-items:center;height:180px;font-size:120px">🌤️</body>`);
    await page.screenshot({ path: path.join(OUT, "icon.png") });
    await ctx.close();
  });

  await step("media/today.png (תמונת היום)", async () => {
    const ctx = await browser.newContext({ ...ctxOpts, viewport: { width: 430, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(BASE + "?video=1");
    await page.addStyleTag({ content: "html.video body{zoom:1}" });
    await page.waitForSelector(".item");
    await page.waitForTimeout(7000);
    await page.screenshot({ path: path.join(OUT, "media", "today.png"), fullPage: true });
    await ctx.close();
  });

  await step("media/today.mp4 (סרטון היום)", async () => {
    // מודדים כמה גבוה העמוד, ואז מקליטים את כולו בחדות כפולה
    const m = await browser.newContext({ ...ctxOpts, viewport: { width: 860, height: 800 } });
    const mp = await m.newPage();
    await mp.goto(BASE + "?video=1");
    await mp.waitForSelector(".item");
    await mp.waitForTimeout(5000);
    let H = await mp.evaluate(() => document.documentElement.scrollHeight);
    await m.close();
    H = Math.min(H + (H % 2), 3600);

    const ctx = await browser.newContext({ ...ctxOpts, viewport: { width: 860, height: H }, recordVideo: { dir: "rec", size: { width: 860, height: H } } });
    const page = await ctx.newPage();
    await page.goto(BASE + "?video=1");
    await page.waitForTimeout(9500);
    const video = page.video();
    await ctx.close();
    const webm = await video.path();
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "0.6", "-i", webm, "-t", "8.5",
      "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-c:v", "libx264", "-crf", "27",
      "-preset", "medium", "-movflags", "+faststart", "-an", path.join(OUT, "media", "today.mp4")]);
  });

  await browser.close();
  server.close();
}
console.log("סיום. קבצים:", fs.readdirSync(OUT, { recursive: true }).join(", "));
