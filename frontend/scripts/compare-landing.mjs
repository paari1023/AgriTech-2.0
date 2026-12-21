import { chromium } from '@playwright/test';

const selectors = [
  'body',
  '.site-header',
  '.brand',
  '.hero-layout',
  '.hero-copy h1',
  '.hero-description',
  '.button',
  '.journey-card',
  '.module-card',
  '.role-card',
  '.honesty-card',
  '.browser-frame',
  '.faq-item',
  '.footer',
];

const urls = {
  legacy: 'http://127.0.0.1:5174/index.html',
  next: 'http://localhost:3000/',
};

const browser = await chromium.launch();

async function inspect(name, url) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const result = await page.evaluate((list) => {
    const styleKeys = [
      'fontFamily',
      'fontSize',
      'fontWeight',
      'lineHeight',
      'color',
      'backgroundColor',
      'paddingTop',
      'marginTop',
      'borderRadius',
      'display',
      'gridTemplateColumns',
    ];
    const elements = {};
    for (const selector of list) {
      const element = document.querySelector(selector);
      if (!element) {
        elements[selector] = null;
        continue;
      }
      const computed = getComputedStyle(element);
      const styles = {};
      for (const key of styleKeys) styles[key] = computed[key];
      const box = element.getBoundingClientRect();
      elements[selector] = {
        tag: element.tagName,
        text: element.textContent?.trim().slice(0, 90),
        box: {
          x: Math.round(box.x),
          y: Math.round(box.y + window.scrollY),
          width: Math.round(box.width),
          height: Math.round(box.height),
        },
        styles,
      };
    }
    return {
      title: document.title,
      bodyText: document.body.innerText.replace(/\s+/g, ' ').trim(),
      counts: {
        journey: document.querySelectorAll('.journey-card').length,
        modules: document.querySelectorAll('.module-card').length,
        roles: document.querySelectorAll('.role-card').length,
        faqs: document.querySelectorAll('.faq-item').length,
        images: document.querySelectorAll('img').length,
      },
      elements,
    };
  }, selectors);
  await page.close();
  return { name, errors, ...result };
}

const legacy = await inspect('legacy', urls.legacy);
const next = await inspect('next', urls.next);
await browser.close();

console.log('COUNTS', JSON.stringify({ legacy: legacy.counts, next: next.counts }, null, 2));
console.log('TITLE', JSON.stringify({ legacy: legacy.title, next: next.title }));
console.log('TEXT EQUAL', legacy.bodyText === next.bodyText);
if (legacy.bodyText !== next.bodyText) {
  const legacyWords = legacy.bodyText.split(' ');
  const nextWords = next.bodyText.split(' ');
  console.log('legacy length', legacyWords.length, 'next length', nextWords.length);
  for (let i = 0; i < Math.max(legacyWords.length, nextWords.length); i += 1) {
    if (legacyWords[i] !== nextWords[i]) {
      console.log(
        'first diff at',
        i,
        JSON.stringify(legacyWords.slice(i, i + 12).join(' ')),
        '!=',
        JSON.stringify(nextWords.slice(i, i + 12).join(' ')),
      );
      break;
    }
  }
}
console.log('ERRORS', JSON.stringify({ legacy: legacy.errors, next: next.errors }, null, 2));

for (const selector of selectors) {
  const a = legacy.elements[selector];
  const b = next.elements[selector];
  if (!a || !b) {
    console.log(`MISSING ${selector}`, { legacy: Boolean(a), next: Boolean(b) });
    continue;
  }
  const styleDiff = {};
  for (const key of Object.keys(a.styles)) {
    if (a.styles[key] !== b.styles[key]) styleDiff[key] = [a.styles[key], b.styles[key]];
  }
  const boxDiff = {};
  for (const key of Object.keys(a.box)) {
    if (Math.abs(a.box[key] - b.box[key]) > 2) boxDiff[key] = [a.box[key], b.box[key]];
  }
  if (Object.keys(styleDiff).length || Object.keys(boxDiff).length) {
    console.log(`DIFF ${selector}`, JSON.stringify({ box: boxDiff, styles: styleDiff }));
  }
}
