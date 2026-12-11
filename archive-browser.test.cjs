// Archive flow on mobile and desktop; every API request is intercepted with synthetic fixtures.
// NODE_PATH=<directory containing playwright> node archive-browser.test.cjs
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.UX_BASE_URL || 'http://localhost:3917';
const roles = ['vocal','guitar','bass','drum','keyboard'];
function fixture(id, extra = {}) {
  return {id, title:'곡 '+id, artist:'Artist', link:'', createdBy:'Livio', createdAt:'2026-09-16T00:00:00Z',
    slots:Object.fromEntries(roles.map(r=>[r,1])), members:Object.fromEntries(roles.map(r=>[r,[]])),
    comments:[{id:'c-'+id,author:'Livio',text:'메모 '+id}], ...extra};
}
(async () => {
  for (const engine of ['chromium','webkit']) {
    for (const viewport of [{width:390,height:844},{width:1440,height:1000}]) {
      const browser = await ({chromium,webkit}[engine]).launch();
      try {
        const context = await browser.newContext({viewport, hasTouch: viewport.width < 500});
        const songs = [fixture('a'), fixture('b'), fixture('old', {archivedAt:'2026-12-01T00:00:00Z', archivedBy:'Livio'})];
        const page = await context.newPage();
        const errors = [], calls = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(() => { localStorage.setItem('accesscode','ux-test'); localStorage.setItem('nickname','Livio'); });
        await page.route('**/api/**', async route => {
          const req = route.request(), path = new URL(req.url()).pathname;
          let body;
          if (path === '/api/members') body = {members:[{name:'Livio',slack:'Livio',avatar:''}]};
          else if (path === '/api/schedule') body = {dates:[],startHour:10,endHour:22,availability:{},confirmed:[]};
          else if (path === '/api/songs' && req.method() === 'GET') body = {songs};
          else if (path === '/api/export-config') body = {};
          else if (path.endsWith('/archive')) {
            calls.push(req.method() + ' ' + path);
            const s = songs.find(s => s.id === path.split('/')[3]);
            if (req.method() === 'POST') { assert.equal(req.postDataJSON().name, 'Livio'); Object.assign(s, {archivedAt:'2026-12-11T00:00:00Z', archivedBy:'Livio'}); }
            else { delete s.archivedAt; delete s.archivedBy; }
            body = s;
          }
          else throw new Error('Unexpected API request ' + req.method() + ' ' + path);
          await route.fulfill({status:200, contentType:'application/json', body:JSON.stringify(body)});
        });
        const ids = () => page.$$eval('#songs .song', els => els.map(e => e.dataset.id).sort());
        const tap = loc => viewport.width < 500 ? loc.tap() : loc.click();
        await page.goto(base);
        await page.locator('#songs .song').first().waitFor();
        assert.deepEqual(await ids(), ['a','b'], 'archived song hidden from default view');
        assert.equal(await page.locator('#filters .archive .cnt').innerText(), '1');
        assert.match(await page.locator('#song-count').innerText(), /2\/2곡/);
        assert.match(await page.locator('#state-filter option[value="all"]').innerText(), /· 2$/);

        await tap(page.locator('.song[data-id="a"] .row-head'));
        await tap(page.locator('#song-dialog [data-act="archive"]'));
        await page.waitForFunction(() => !document.querySelector('#song-dialog').open);
        assert.deepEqual(await ids(), ['b']);
        assert.match(await page.locator('#workspace-status').innerText(), /아카이브로 옮겼어요/);
        assert.equal(await page.locator('#filters .archive .cnt').innerText(), '2');

        await tap(page.locator('#filters .archive'));
        assert.deepEqual(await ids(), ['a','old'], 'archive view shows only archived songs');
        assert.equal(await page.locator('#filters .archive').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('[data-group="archived"]').isVisible(), true);
        await tap(page.locator('.song[data-id="old"] .row-head'));
        assert.match(await page.locator('#song-dialog').innerText(), /메모 old/, 'comments kept on archived song');
        await tap(page.locator('#song-dialog [data-act="unarchive"]'));
        await page.waitForFunction(() => !document.querySelector('#song-dialog').open);
        assert.deepEqual(await ids(), ['a']);

        await tap(page.locator('#active-filters [data-clear="archive"]'));
        assert.deepEqual(await ids(), ['b','old'], 'restored song back on default view');
        assert.deepEqual(calls, ['POST /api/songs/a/archive', 'DELETE /api/songs/old/archive']);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'page overflow');
        if (viewport.width < 500) await page.screenshot({path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/archive-' + engine + '.png' : undefined});
        assert.deepEqual(errors, []);
        console.log(engine + ' ' + viewport.width + ': PASS archive, archive view, restore, counts');
        await context.close();
      } finally { await browser.close(); }
    }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
