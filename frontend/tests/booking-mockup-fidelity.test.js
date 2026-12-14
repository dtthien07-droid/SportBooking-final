'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const pages = [
  {
    mockup: path.join(root, 'docs', '02-design', 'mockups', 'lich-su-dat-san.html'),
    output: path.join(root, 'frontend', 'lich-su-dat-san.html')
  },
  {
    mockup: path.join(root, 'docs', '02-design', 'mockups', 'chi-tiet-don-dat-san.html'),
    output: path.join(root, 'frontend', 'chi-tiet-don-dat-san.html')
  }
];
const profilePage = {
  mockup: path.join(root, 'docs', '02-design', 'mockups', 'ho-so-ca-nhan.html'),
  output: path.join(root, 'frontend', 'profile', 'profile.html')
};

function markupWithoutScripts(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
}

function classNames(html) {
  const classes = new Set();
  for (const match of markupWithoutScripts(html).matchAll(/\bclass\s*=\s*(["'])(.*?)\1/gs)) {
    for (const name of match[2].split(/\s+/).filter(Boolean)) classes.add(name);
  }
  return classes;
}

for (const { mockup, output } of pages) {
  test(`${path.basename(output)} retains all mockup markup classes`, () => {
    const sourceClasses = classNames(fs.readFileSync(mockup, 'utf8'));
    let outputMarkup = fs.readFileSync(output, 'utf8');
    if (outputMarkup.includes('data-shared-footer')) {
      assert.match(outputMarkup, /<script src=["']\/shared\/footer\.js["']/);
      const footerScript = fs.readFileSync(path.join(root, 'frontend', 'shared', 'footer.js'), 'utf8');
      const footerClasses = footerScript.match(/footer\.className = '([^']+)'/);
      assert.ok(footerClasses, 'Shared footer must define its root classes.');
      outputMarkup += `<footer class="${footerClasses[1]}">${footerScript}</footer>`;
    }
    const outputClasses = classNames(outputMarkup);
    const intentionallyRemoved = new Set([['material', '-symbols-outlined'].join('')]);
    if (path.basename(output) === 'chi-tiet-don-dat-san.html') {
      intentionallyRemoved.add('text-outline-variant');
      // Static matchmaking mockup classes were replaced by status-driven controls.
      [
        'hover:bg-gray-100', 'sm:items-center', 'bg-orange-100', 'text-slate-500',
        'bg-emerald-50', 'border-emerald-200', 'p-3.5', 'bg-orange-50/80',
        'border-orange-200', 'text-orange-950', 'bg-secondary/15', 'text-orange-900',
        'text-orange-800', 'py-1.5', 'sm:self-auto', 'sm:w-auto', 'hover:bg-red-50',
        'text-[17px]', 'border-2', 'border-primary', 'text-slate-900', 'py-0.2',
        'bg-pink-100', 'text-pink-700', 'text-slate-600', 'items-stretch',
        'text-slate-700', 'hover:bg-emerald-100', 'text-[15px]', 'bg-blue-50',
        'hover:bg-blue-100', 'border-blue-200', 'text-emerald-900', 'bg-amber-50/70',
        'border-amber-200', 'bg-amber-100', 'text-amber-800', 'text-amber-950',
        'hover:bg-orange-600'
      ].forEach((name) => intentionallyRemoved.add(name));
      [
        'bg-secondary-fixed/50',
        'border-secondary-fixed',
        'gap-0.5',
        'text-on-secondary-fixed',
        'flex-col-reverse',
        'sm:flex-1'
      ].forEach((name) => intentionallyRemoved.add(name));
      intentionallyRemoved.add('w-fit'); // Used only by the removed textual ticket-code container.
      intentionallyRemoved.add('tracking-widest'); // Used only by the removed textual ticket code.
    } else {
      intentionallyRemoved.add('self-start');
      intentionallyRemoved.add('md:self-auto');
    }
    const missingClasses = [...sourceClasses]
      .filter((name) => !outputClasses.has(name) && !intentionallyRemoved.has(name));
    assert.deepEqual(missingClasses, []);
  });

  test(`${path.basename(output)} contains no legacy mockup scripts or local storage`, () => {
    const html = fs.readFileSync(output, 'utf8');
    assert.doesNotMatch(html, /localStorage/i);
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)].map((match) => match[1]);
    assert.ok(scripts.some((attributes) => /cdn\.tailwindcss\.com/i.test(attributes)));
    assert.ok(scripts.some((attributes) => /id=["']tailwind-config["']/i.test(attributes)));
    assert.ok(scripts.every((attributes) =>
      /(?:cdn\.tailwindcss\.com|id=["']tailwind-config["']|src=["']\/(?:assets|booking|matchmaking|shared|reviews)\/[^"']+\.js["'])/i
        .test(attributes)
    ));
    assert.doesNotMatch(html, /firebase|realtime-sync|auth\.js|notification-header/i);
  });
}

test('booking detail has working matchmaking state and owner actions', () => {
  const html = fs.readFileSync(path.join(root, 'frontend', 'chi-tiet-don-dat-san.html'), 'utf8');
  assert.match(html, /id="btnMatchOpen"/);
  assert.match(html, /id="btnMatchRelax"/);
  assert.match(html, /id="btnMatchCancel"/);
  assert.match(html, /id="matchStateWaiting"/);
  assert.match(html, /id="matchStateMatched"/);
  assert.match(html, /id="matchStateCancelled"/);
});

test('profile page retains the mockup layout classes for supported blocks', () => {
  const sourceClasses = classNames(fs.readFileSync(profilePage.mockup, 'utf8'));
  const outputClasses = classNames(fs.readFileSync(profilePage.output, 'utf8'));
  const requiredClasses = [
    'bg-surface',
    "font-['Be_Vietnam_Pro']",
    'text-on-surface',
    'antialiased',
    'max-w-[1440px]',
    'px-margin',
    'py-space-xl',
    'grid',
    'grid-cols-1',
    'lg:grid-cols-12',
    'lg:col-span-4',
    'lg:col-span-8',
    'bg-surface-container-lowest',
    'rounded-xl',
    'p-space-lg',
    'shadow-sm',
    'font-headline-sm',
    'font-label-md',
    'font-body-sm',
    'focus:outline-none',
    'focus:ring-2',
    'focus:ring-primary',
    'transition-all'
  ];
  assert.deepEqual(
    requiredClasses.filter((name) => !sourceClasses.has(name)),
    [],
    'The fidelity check must use classes present in the profile mockup.'
  );
  assert.deepEqual(
    requiredClasses.filter((name) => !outputClasses.has(name)),
    []
  );
});

test('profile page keeps the supported account and password blocks', () => {
  const html = fs.readFileSync(profilePage.output, 'utf8');
  assert.match(html, /<aside\b/);
  assert.match(html, /<nav\b/);
  assert.match(html, /data-form=["']profile["']/);
  assert.match(html, /data-form=["']password["']/);
  assert.match(html, /data-profile-loading/);
  assert.match(html, /data-profile-error/);
});

test('history detail links use the booking_id query parameter', () => {
  const html = fs.readFileSync(pages[0].output, 'utf8');
  const historyScript = fs.readFileSync(path.join(root, 'frontend', 'booking', 'booking-history-page.js'), 'utf8');
  assert.match(html, /<script src=["']\/shared\/back-nav\.js["']/);
  assert.match(html, /<span>Xem chi tiết<\/span>/);
  assert.match(historyScript, /SportBookingBackNav\.buildDetailUrl\(booking\.booking_id,/);
});

test('detail page replaces the order breadcrumb with dynamic back buttons', () => {
  const html = fs.readFileSync(pages[1].output, 'utf8');
  assert.doesNotMatch(html, /aria-label="Breadcrumb"/);
  assert.equal((html.match(/data-back-button/g) || []).length, 2);
  assert.match(html, /<script src=["']\/shared\/back-nav\.js["']/);
});
