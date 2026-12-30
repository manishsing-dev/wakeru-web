import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const sections = [
  { id: 'how', heading: 'Four steps between you', body: 'Create your trip' },
  { id: 'security', heading: 'Your trips are yours.', body: 'Secure authentication' },
  { id: 'compare', heading: 'Not just an', body: 'The whole journey' },
];

async function isolateLanding(context: BrowserContext, page: Page) {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL || !['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
    throw new Error('Landing regression requires an isolated loopback server');
  }
  const origin = new URL(baseURL).origin;
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue()
    : route.abort());
  await page.route('**/api/**', route => route.fulfill({
    contentType: 'application/json', status: 200,
    body: JSON.stringify({ success: true, data: { theme: null } }),
  }));
  await context.addInitScript(() => localStorage.setItem('wakeru_consent_preferences_v1', JSON.stringify({
    hasRecordedDecision: true, source: 'banner', updatedAt: new Date().toISOString(),
    location: false, camera: false, contacts: false, marketing: false, analytics: false,
  })));
}

test('landing sections retain their reveal content and phone tabs work on desktop', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  for (const { id, heading, body } of sections) {
    const section = page.locator(`#${id}`);
    const title = section.getByRole('heading', { name: new RegExp(heading.replace('.', '\\.')) }).first();
    await title.scrollIntoViewIfNeeded();
    await expect(title).toBeVisible();
    await expect(section.locator('.mask-on .mask-line').first()).toBeVisible();
    const item = section.getByText(body, { exact: true }).first();
    await item.scrollIntoViewIfNeeded();
    await expect(item).toBeVisible();
    await expect(item.locator('xpath=ancestor::div[contains(@class,"landing-reveal")][1]')).toHaveCSS('opacity', '1');
  }
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#landing-main$/);
  const phone = page.locator('#mobile');
  await phone.getByRole('tab', { name: 'Alerts' }).focus();
  await page.keyboard.press('Enter');
  await expect(phone.getByRole('tab', { name: 'Alerts' })).toHaveAttribute('aria-selected', 'true');
  await expect(phone.getByText('Pack beach towels', { exact: true })).toBeVisible();
  await phone.getByRole('tab', { name: 'Dashboard' }).click();
  await expect(phone.getByText('Bali Escape 🌴', { exact: true })).toBeVisible();
});

test('mobile with reduced motion keeps static sections visible and interactive tabs intact', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#how');
  for (const { id, body } of sections) {
    const section = page.locator(`#${id}`);
    const text = section.getByText(body, { exact: true }).first();
    await text.scrollIntoViewIfNeeded();
    await expect(text).toBeVisible();
    await expect(section.locator('.landing-reveal').first()).toHaveCSS('opacity', '1');
    await expect(section.locator('.mask-line > span').first()).toHaveCSS('transform', 'none');
  }
  const mobile = page.locator('#mobile');
  await mobile.getByRole('tab', { name: 'Expense' }).click();
  await expect(mobile.getByRole('tab', { name: 'Expense' })).toHaveAttribute('aria-selected', 'true');
  await expect(mobile.getByText('Split 4 ways →', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('no-script visitor can read the server-rendered marketing headings and cards', async ({ browser }) => {
  const baseURL = test.info().project.use.baseURL;
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  try {
    const page = await context.newPage();
    await isolateLanding(context, page);
    // The assertions need the parsed HTML and applied CSS, not every deferred image.
    await page.goto('/#how', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#top h1')).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading Wakeru...' })).not.toBeVisible();
    for (const { id, heading, body } of sections) {
      const section = page.locator(`#${id}`);
      const title = section.getByRole('heading', { name: new RegExp(heading.replace('.', '\\.')) }).first();
      await title.scrollIntoViewIfNeeded();
      await expect(title).toBeVisible();
      await expect(section.locator('.mask-line > span').first()).toHaveCSS('transform', 'none');
      const item = section.getByText(body, { exact: true }).first();
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeVisible();
      await expect(item.locator('xpath=ancestor::div[contains(@class,"landing-reveal")][1]')).toHaveCSS('opacity', '1');
    }
  } finally {
    await context.close();
  }
});

test('public auth and nested action routes still resolve their own pages', async ({ page, context }) => {
  await isolateLanding(context, page);
  // Signed-out synthetic response: never enter credentials or submit a request.
  await page.route('**/api/v1/auth/**', route => route.fulfill({
    status: 401,
    json: { success: false, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } },
  }));
  await page.goto('/login?force=1');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByLabel('Email Address')).toBeVisible();
  await page.goto('/verify-email?email=qa%40example.test');
  await expect(page.getByText('Verify Your Email', { exact: true })).toBeVisible();
  await expect(page.getByText('qa@example.test', { exact: true })).toBeVisible();
  await page.goto('/auth/action');
  await expect(page.getByText('Invalid Security Link', { exact: true })).toBeVisible();
});

test('hero and marketing sections share the evergreen public brand on desktop and mobile', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [1920, 390]) {
    await page.setViewportSize({ width, height: 940 });
    await page.goto('/#how');
    const hero = page.locator('#top');
    const how = page.locator('#how');
    await expect(hero).toHaveCSS('background-color', 'rgb(12, 33, 25)');
    await expect(how).toHaveCSS('background-color', 'rgb(12, 33, 25)');
    await expect(hero.locator('h1')).toHaveCSS('color', 'rgb(245, 240, 222)');
    await expect(how.locator('h2')).toHaveCSS('color', 'rgb(245, 240, 222)');
    await expect(how.locator('ol > li')).toHaveCount(4);
    expect(await how.evaluate(el => getComputedStyle(el).backgroundImage)).not.toContain('186, 230, 253');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  // Public brand stays cohesive even with an existing personal accent.
  // The saved setting is intentionally retained; no permissions or values are changed.
  await page.evaluate(() => localStorage.setItem('landingAccent', 'blue'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-landing-accent', 'blue');
  const chosen = await page.locator('#how').evaluate(el => getComputedStyle(el).getPropertyValue('--landing-primary').trim());
  expect(chosen).toBe('#e9bc74');
  expect(await page.evaluate(() => localStorage.getItem('landingAccent'))).toBe('blue');
  await expect(page.locator('#how h2')).toHaveCSS('color', 'rgb(245, 240, 222)');
});

test('marketing theme tokens do not leak into authentication', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.route('**/api/v1/auth/**', route => route.fulfill({
    status: 401,
    json: { success: false, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } },
  }));
  await page.goto('/login?force=1');
  const auth = page.locator('.landing-auth-shell');
  await expect(auth).toBeVisible();
  const palette = await auth.evaluate(el => ({
    ink: getComputedStyle(el).getPropertyValue('--color-ink').trim(),
    canvas: getComputedStyle(el).getPropertyValue('--landing-canvas').trim(),
  }));
  expect(palette).toEqual({ ink: '#0f172a', canvas: '' });
});

for (const width of [390, 1440]) {
  test(`marketing text is readable while client JavaScript is stalled at ${width}px`, async ({ page, context }) => {
    await isolateLanding(context, page);
    await page.setViewportSize({ width, height: 844 });
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    let heldScripts = 0;
    await page.route('**/_next/static/**/*.js*', async route => {
      heldScripts++;
      await waiting;
      await route.continue().catch(() => {});
    });
    try {
      await page.goto('/#how', { waitUntil: 'commit' });
      await expect.poll(() => heldScripts).toBeGreaterThan(0);
      const how = page.locator('#how');
      await expect(page.locator('#top h1')).toBeVisible();
      await expect(how.getByRole('heading').first()).toBeVisible();
      await expect(how.getByText('Create your trip', { exact: true })).toBeVisible();
      await expect(how.locator('[data-reveal-animate]')).toHaveCount(0);
      await expect(how.locator('.landing-reveal').first()).toHaveCSS('opacity', '1', { timeout: 3000 });
      await expect(how.locator('.mask-line > span').first()).toHaveCSS('transform', 'none', { timeout: 3000 });
      // Anchor navigation and the real copy remain available before hydration.
      const heading = how.getByRole('heading', {name:/Four steps between you/}).first();
      await how.locator('.mask-line').first().scrollIntoViewIfNeeded();
      expect(await heading.evaluate(el => {
        const line = el.querySelector('.mask-line > span');
        return line && getComputedStyle(line).transform === 'none';
      })).toBe(true);
    } finally {
      release();
    }
  });
}

test('reduced-motion visitors do not subscribe hundreds of optional reveal elements', async ({page,context})=>{
  await isolateLanding(context,page);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await context.addInitScript(()=>{
    const Original=window.IntersectionObserver;
    const seen=new Set<Element>();
    class Probe extends Original {
      observe(target:Element){
        if(target.classList.contains('landing-reveal') || target.querySelector(':scope > .contents > .mask-line')) seen.add(target);
        super.observe(target);
      }
    }
    window.IntersectionObserver=Probe;
    Object.defineProperty(window,'__observedRevealCount',{get:()=>seen.size});
  });
  await page.goto('/');
  // Verify hydration with the actual mobile demo control rather than a sleep.
  const phone=page.locator('#mobile');
  await phone.getByRole('tab',{name:'Alerts'}).click();
  await expect(phone.getByText('Pack beach towels',{exact:true})).toBeVisible();
  const count=await page.evaluate(()=>Reflect.get(window,'__observedRevealCount'));
  console.log('optional motion target observations under reduced motion:',count);
  expect(count).toBe(0);
  await expect(page.locator('#how .landing-reveal').first()).toHaveCSS('opacity','1');
});

test('landing motion follows preference changes and releases detached and unmounted targets', async ({page,context})=>{
  await isolateLanding(context,page);
  await page.emulateMedia({reducedMotion:'reduce'});
  await context.addInitScript(()=>{
    const Original=window.IntersectionObserver;
    const byObserver=new Map<IntersectionObserver,Set<Element>>();
    const isTarget=(target:Element)=>target.hasAttribute('data-landing-enter');
    class Probe extends Original {
      observe(target:Element){
        if(isTarget(target)){
          let nodes=byObserver.get(this);
          if(!nodes)byObserver.set(this,nodes=new Set());
          nodes.add(target);
        }
        super.observe(target);
      }
      unobserve(target:Element){byObserver.get(this)?.delete(target);super.unobserve(target);}
      disconnect(){byObserver.delete(this);super.disconnect();}
    }
    window.IntersectionObserver=Probe;
    Object.defineProperties(window,{
      __activeLandingMotionTargets:{get:()=>[...byObserver.values()].reduce((n,targets)=>n+targets.size,0)},
      __activeLandingMotionObservers:{get:()=>[...byObserver.values()].filter(targets=>targets.size>0).length},
      __hasFixtureTarget:{get:()=>[...byObserver.values()].some(targets=>[...targets].some(target=>target.id==='qa-motion-fixture'))},
    });
  });
  await page.goto('/');
  const phone=page.locator('#mobile');
  await phone.getByRole('tab',{name:'Alerts'}).click();
  await expect(phone.getByText('Pack beach towels',{exact:true})).toBeVisible();
  const active=()=>page.evaluate(()=>Reflect.get(window,'__activeLandingMotionTargets'));
  await expect.poll(active).toBe(0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect.poll(active).toBeGreaterThan(100);
  expect(await page.evaluate(()=>Reflect.get(window,'__activeLandingMotionObservers'))).toBeLessThanOrEqual(2);
  const root=page.locator('[data-landing-motion-root]');
  // Exercise a late-added optional target and its removal while still off-screen.
  await root.evaluate(el=>{
    const node=document.createElement('div');node.id='qa-motion-fixture';node.dataset.landingEnter='reveal';
    node.style.height='24px';node.textContent='Synthetic motion fixture';el.append(node);
  });
  await expect.poll(()=>page.evaluate(()=>Reflect.get(window,'__hasFixtureTarget'))).toBe(true);
  await page.locator('#qa-motion-fixture').evaluate(el=>el.remove());
  await expect.poll(()=>page.evaluate(()=>Reflect.get(window,'__hasFixtureTarget'))).toBe(false);
  await page.locator('#how h2').scrollIntoViewIfNeeded();
  await expect(page.locator('#how [data-mask-animate="true"]').first()).toBeVisible();
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect.poll(active).toBe(0);
  await expect(root.locator('[data-reveal-animate],[data-mask-animate]')).toHaveCount(0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect.poll(active).toBeGreaterThan(100);
  // The heading already played; changing the preference does not replay it.
  await expect(page.locator('#how [data-mask-animate="true"]')).toHaveCount(0);
  await page.getByRole('link',{name:'Log in',exact:true}).first().click();
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(active).toBe(0);
});

test('marketing uses one quiet evergreen canvas and no idle blur or perpetual effects', async ({page,context})=>{
  await isolateLanding(context,page);
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    const main=page.locator('#landing-main');
    await expect(main.locator(':scope > section')).toHaveCount(34);
    for(const id of ['top','how','features','problem','planner','split','settle','book','discover','finance','faq']){
      const section=main.locator('#'+id);
      await expect(section).toHaveCSS('background-color','rgb(12, 33, 25)');
      if(id==='top') {
        expect(await section.evaluate(el=>getComputedStyle(el).backgroundImage)).not.toContain('url(');
        await expect(section.locator('svg.landing-hero-contour[aria-hidden="true"]')).toBeVisible();
      } else {
        await expect(section).toHaveCSS('background-image','none');
      }
    }
    const nav=page.getByRole('navigation',{name:'Main'});
    await expect(nav).toHaveCSS('backdrop-filter','none');
    const before=await nav.boundingBox();
    await page.locator('#how h2').scrollIntoViewIfNeeded();
    const after=await nav.boundingBox();
    expect(after?.height).toBe(before?.height); expect(after?.width).toBe(before?.width);
    await expect(page.locator('#how .landing-glass').first()).toHaveCSS('background-color','rgb(25, 56, 44)');
    await expect(page.locator('#how .landing-glass').first()).toHaveCSS('backdrop-filter','none');
    const work=await page.evaluate(()=>({
      perpetual:document.getAnimations().filter(a=>a.effect?.getTiming().iterations===Infinity).length,
      blurred:[...document.querySelectorAll('.landing-glass,.landing-glass-inner')].filter(el=>getComputedStyle(el).backdropFilter!=='none').length,
      scroll:getComputedStyle(document.documentElement).scrollBehavior,
    }));
    expect(work).toEqual({perpetual:0,blurred:0,scroll:'auto'});
    await page.locator('#how').scrollIntoViewIfNeeded();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    if(width===390){
      const cta=page.locator('.landing-fixed-cta');
      await page.locator('#features h2').scrollIntoViewIfNeeded();
      await expect(cta).toBeVisible(); await expect(cta).toHaveAttribute('tabindex','0');
      await page.getByRole('button',{name:'Open menu'}).click();
      await expect(page.getByRole('dialog',{name:'Navigation menu'})).toBeVisible();
      await page.keyboard.press('Escape'); await expect(page.getByRole('dialog',{name:'Navigation menu'})).toHaveCount(0);
      await page.locator('#top h1').scrollIntoViewIfNeeded();
      await expect(cta).toHaveAttribute('tabindex','-1');
    }
  }
});

test('teal passport feature carries the hero artwork without breaking the evergreen canvas', async ({page,context}, testInfo)=>{
  await isolateLanding(context,page);
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto('/#story');
    const story = page.locator('#story');
    const feature = story.locator(':scope > div').first();
    const heading = story.getByRole('heading',{name:/The journey ends/});
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeVisible({timeout:30000});
    await expect(story.getByRole('link',{name:'Explore your trips'})).toHaveAttribute('href','/dashboard');
    await expect(story).toHaveCSS('background-color','rgb(12, 33, 25)');
    await expect(feature).toHaveCSS('background-color','rgb(10, 53, 56)');
    const appearance = await feature.evaluate(el => {
      const css = getComputedStyle(el);
      return {image:css.backgroundImage, radius:parseFloat(css.borderRadius),filter:css.backdropFilter,animations:css.animationName,
        inside:el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth+1};
    });
    expect(appearance.image).toContain('/landing-route-contours.svg');
    expect(appearance.image).toContain('radial-gradient');
    expect(appearance.radius).toBeGreaterThan(10);
    expect(appearance.filter).toBe('none');
    expect(appearance.animations).toBe('none');
    expect(appearance.inside).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath(`story-${width}.png`)});
  }
});

test('compact hero keeps first-screen actions and actual artwork visible while preserving the interactive trip', async ({page,context},testInfo)=>{
  await isolateLanding(context,page);
  await page.emulateMedia({reducedMotion:'reduce'});
  for (const viewport of [{width:1920,height:900},{width:1440,height:900},{width:1280,height:720},{width:390,height:844}]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const hero=page.locator('#top');
    const nav=page.getByRole('navigation',{name:'Main'});
    const heading=hero.getByRole('heading',{level:1});
    const primary=hero.getByRole('link',{name:'Create Your Trip',exact:true});
    const exampleLink=hero.getByRole('link',{name:'Try a sample trip'});
    const artwork=hero.locator('img[src="/wakeru-product-hero.jpg"]');
    const example=hero.getByRole('region',{name:'Illustrative interactive trip preview'});
    await expect(heading).toBeVisible({timeout:30000});
    await expect(primary).toHaveAttribute('href','/dashboard');
    await expect(exampleLink).toHaveAttribute('href','#trip-preview');
    await expect(artwork).toBeVisible();
    await expect.poll(()=>artwork.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true);
    const [navBox,headingBox,primaryBox,artBox,linkBox,demoBox]=await Promise.all([nav.boundingBox(),heading.boundingBox(),primary.boundingBox(),artwork.boundingBox(),exampleLink.boundingBox(),example.boundingBox()]);
    if(!navBox||!headingBox||!primaryBox||!artBox||!linkBox||!demoBox)throw new Error('Missing hero geometry');
    expect(headingBox.y).toBeGreaterThan(navBox.y+navBox.height);
    expect(primaryBox.y+primaryBox.height).toBeLessThan(viewport.height);
    expect(artBox.y+artBox.height).toBeLessThan(viewport.height+1);
    expect(demoBox.y).toBeGreaterThan(artBox.y+artBox.height);
    expect(linkBox.y+linkBox.height).toBeLessThan(viewport.height+1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    console.log(`hero geometry ${viewport.width}x${viewport.height}: CTA bottom=${Math.round(primaryBox.y+primaryBox.height)} image bottom=${Math.round(artBox.y+artBox.height)} artwork height=${Math.round(artBox.height)} try link bottom=${Math.round(linkBox.y+linkBox.height)} interactive demo top=${Math.round(demoBox.y)}`);
    await page.screenshot({path:testInfo.outputPath(`hero-${viewport.width}.png`)});
    await exampleLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#trip-preview$/);
    await expect(example.getByText('Fictional sample data. No booking or payment is made.')).toBeVisible();
    await example.getByLabel('Sample trip').selectOption('highlands');
    await example.getByRole('button',{name:'Expenses'}).click();
    await expect(example.getByText('Hostel',{exact:true})).toBeVisible();
    await expect(example.getByText('£240',{exact:true})).toBeVisible();
    await example.getByRole('button',{name:'Balances'}).click();
    await expect(example.getByText('Receives £160',{exact:true})).toBeVisible();
    await example.getByRole('button',{name:'Plan'}).click();
    await expect(example.getByText('Highland day trip',{exact:true})).toBeVisible();
    if(viewport.width===1440||viewport.width===390) {
      await page.screenshot({path:testInfo.outputPath(`demo-${viewport.width}.png`)});
      await page.locator('#how h2').scrollIntoViewIfNeeded();
      const cards=page.locator('#how .landing-glass');
      await expect(cards).toHaveCount(4);
      const heights=await cards.evaluateAll(els=>els.map(el=>Math.round(el.getBoundingClientRect().height)));
      expect(Math.max(...heights)).toBeLessThanOrEqual(viewport.width===390?160:184);
      console.log(`four-step cards ${viewport.width}px heights: ${heights.join(',')}`);
      await page.screenshot({path:testInfo.outputPath(`how-${viewport.width}.png`)});
    }
  }
});

test('compact landing delivers the real hero and default sample preview without JavaScript',async({browser})=>{
  const baseURL=test.info().project.use.baseURL;
  const context=await browser.newContext({baseURL,javaScriptEnabled:false,viewport:{width:390,height:844}});
  try {
    const page=await context.newPage();
    await isolateLanding(context,page);
    await page.goto('/',{waitUntil:'domcontentloaded'});
    await expect(page.locator('#top h1')).toBeVisible({timeout:30000});
    await expect(page.getByRole('link',{name:'Create Your Trip',exact:true})).toBeVisible();
    await expect(page.getByRole('status',{name:'Loading Wakeru...'})).not.toBeVisible();
    const link=page.getByRole('link',{name:'Try a sample trip'});
    await link.click();
    await expect(page).toHaveURL(/#trip-preview$/);
    const preview=page.getByRole('region',{name:'Illustrative interactive trip preview'});
    await expect(preview.getByText('Shared costs',{exact:true})).toBeVisible();
    await expect(preview.getByText('₹16,000',{exact:true})).toBeVisible();
    await expect(preview.getByText('Fictional sample data. No booking or payment is made.')).toBeVisible();
    await page.locator('#how').scrollIntoViewIfNeeded();
    await expect(page.locator('#how .landing-glass')).toHaveCount(4);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  } finally {await context.close();}
});


// A small/touch screen gets the same full copy and controls, but no optional
// reveal subscriptions or motion-driven paint, even without reduced motion.
test('narrow mobile landing stays static and interactive with normal motion preference', async ({ page, context }) => {
  await isolateLanding(context, page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await context.addInitScript(() => {
    const Original = window.IntersectionObserver;
    let observed = 0;
    class Probe extends Original {
      observe(target: Element) {
        if (target.hasAttribute('data-landing-enter')) observed += 1;
        super.observe(target);
      }
    }
    window.IntersectionObserver = Probe;
    Object.defineProperty(window, '__mobileMotionObservationCount', { get: () => observed });
  });
  await page.goto('/');
  const mobile = page.locator('#mobile');
  await mobile.getByRole('tab', { name: 'Alerts' }).click();
  await expect(mobile.getByText('Pack beach towels', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, '__mobileMotionObservationCount'))).toBe(0);
  await expect(page.locator('#how .landing-reveal').first()).toHaveCSS('opacity', '1');
});
