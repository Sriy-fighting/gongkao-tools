const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    if (pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
    const filePath = path.join(process.cwd(), pathname);
    if (!filePath.startsWith(process.cwd())) { response.writeHead(403); response.end(); return; }
    fs.readFile(filePath, (error, data) => {
      if (error) { response.writeHead(404); response.end(); return; }
      response.writeHead(200); response.end(data);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('requestfailed', (request) => errors.push(`request:${request.url()} ${request.failure()?.errorText || ''}`));
  page.on('dialog', (dialog) => dialog.accept());

  await page.goto(`http://127.0.0.1:${port}/tools/资料训练/index.html`);
  await page.waitForTimeout(250);
  const initial = await page.evaluate(() => ({
    countControlsRemoved: !document.querySelector('#num-selector, #question-count'),
    total: document.querySelector('#bank-total').textContent,
    sync: Boolean(window.SyncStore)
  }));

  await page.locator('#mode-grid button[data-mode="pct"]').click();
  const pct = await page.evaluate(() => ({
    active: document.querySelector('[data-mode="pct"]').classList.contains('active'),
    countControlsRemoved: !document.querySelector('#num-selector, #question-count'),
    total: document.querySelector('#bank-total').textContent
  }));
  await page.locator('#open-bank').click();
  const bank = await page.evaluate(() => ({
    open: document.querySelector('#bank-modal').classList.contains('open'),
    rows: document.querySelectorAll('.bank-row').length,
    count: document.querySelector('#bank-count').textContent
  }));
  await page.locator('#bank-filter').selectOption('rev');
  const reverseRows = await page.locator('.bank-row').count();
  await page.locator('#bank-filter').selectOption('all');

  await page.locator('#add-question').click();
  const row = page.locator('.bank-row').first();
  await row.locator('input[aria-label="题干"]').fill('7 × 7 = ?');
  await row.locator('input[aria-label="正确答案"]').fill('49');
  await row.locator('[data-save]').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sl-math-journey-question-bank-v1')).some((item) => item.prompt === '7 × 7 = ?' && item.answer === '49'));
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export-bank').click();
  const download = await downloadPromise;
  await row.locator('[data-delete]').click();
  const removed = await page.evaluate(() => !JSON.parse(localStorage.getItem('sl-math-journey-question-bank-v1')).some((item) => item.prompt === '7 × 7 = ?'));

  await page.locator('#close-bank').click();
  await page.evaluate(() => localStorage.setItem('sl-math-journey-question-bank-v1', JSON.stringify([{ id: 'single', type: 'std', prompt: '3 × 3 = ?', answer: '9', distractors: [] }])));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#bank-total')?.textContent === '1');
  await page.locator('#mode-grid button[data-mode="std"]').click();
  await page.locator('#limit-input').fill('60');
  await page.locator('#start-btn').click();
  await page.waitForTimeout(100);
  const question = await page.locator('#q-text').textContent();
  const correct = await page.evaluate((prompt) => JSON.parse(localStorage.getItem('sl-math-journey-question-bank-v1')).find((item) => item.prompt === prompt).answer, question);
  const choices = page.locator('.choice');
  const choiceCount = await choices.count();
  const index = await choices.evaluateAll((buttons, answer) => buttons.findIndex((button) => button.dataset.value === answer), correct);
  if (choiceCount !== 4 || index < 0) throw new Error('Four-choice question missing correct answer');
  await page.keyboard.press(String.fromCharCode(65 + index));
  await page.waitForTimeout(650);
  const completed = await page.locator('#play-view h1').textContent();

  const result = { initial, pct, bank, reverseRows, saved, export: download.suggestedFilename(), removed, question, correct, choiceCount, completed, errors };
  console.log(JSON.stringify(result));
  if (errors.length) throw new Error(errors.join(' | '));
  await browser.close();
  server.close();
})().catch((error) => { console.error(error); process.exit(1); });
