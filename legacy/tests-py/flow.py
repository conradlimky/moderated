import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":1000})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(URL); await pg.evaluate("()=>localStorage.clear()"); await pg.goto(URL); await pg.wait_for_timeout(500)
        print('first visit tab:', await pg.evaluate("()=>document.querySelector('nav.tabs button.on, .wordmark.on')?.dataset.tab"), '| generate disabled:', await pg.locator('button[data-act=generate]').is_disabled())
        await pg.screenshot(path='/home/claude/test/r3/f_home.png')
        await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(2000)
        pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
        print('planner dialogs:', await pf.locator('[role=dialog]').count(), '| modules:', await pf.locator('.module-card, [data-module-code]').count())
        await pg.click('button[data-tab="home"]'); await pg.wait_for_timeout(300)
        await pg.fill('#h-deg',''); await pg.click('#h-deg'); await pg.keyboard.type('comp sci'); await pg.keyboard.press('Enter')
        await pg.select_option('#h-adm','24'); await pg.wait_for_timeout(200)
        print('home degree:', await pg.input_value('#h-deg'), await pg.evaluate("()=>JSON.parse(localStorage.getItem('moderated.profile')).majorId"))
        print('generate disabled after degree:', await pg.locator('button[data-act=generate]').is_disabled())
        await pg.click('button[data-act=generate]'); await pg.wait_for_timeout(2500)
        cards=[re.sub(r'\s+',' ',t) for t in await pf.locator('.stat-card').all_inner_texts()]
        print('poly 24 CS:', re.sub(r'\s+',' ',await pf.locator('.total-hero').first.inner_text())[:80], cards[-1][:60])
        # Explore: load Mathematics sample plan
        await pg.click('nav.tabs button[data-tab="explore"]'); await pg.wait_for_timeout(1500)
        btn=pf.get_by_role('button',name=re.compile('Load a sample plan for Mathematics'))
        print('explore buttons:', await pf.get_by_role('button',name=re.compile('Load a sample plan for')).count())
        await btn.first.click(); await pg.wait_for_timeout(400)
        await pf.get_by_role('button',name='Load sample plan').last.click(); await pg.wait_for_timeout(2500)
        await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(1200)
        cards=[re.sub(r'\s+',' ',t) for t in await pf.locator('.stat-card').all_inner_texts()]
        print('math sample:', cards)
        await pg.click('button[data-tab="home"]'); await pg.wait_for_timeout(300)
        print('home degree now:', await pg.input_value('#h-deg'), '| second:', await pg.input_value('#h-deg2'))
        await pg.screenshot(path='/home/claude/test/r3/f_home2.png')
        print('ERR',errs); await b.close()
asyncio.run(main())
