import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
exec(open('removal2.py').read().split('async def run')[0])
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":1000})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        major='computer-science'
        prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':None,'matric':'2025-2026','minorIds':['urban-studies'],'pathways':[]}
        await pg.goto(URL+'#home'); await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); await pg.reload(); await pg.wait_for_timeout(400)
        await pg.click('button[data-act="generate"]'); pf=await frame(pg); await pg.wait_for_timeout(1200)
        await pf.locator('[data-code="UE0001"]').first.hover()
        await pf.locator('[aria-label="Edit UE0001"]').first.click(force=True); await pg.wait_for_timeout(400)
        await pf.get_by_label('Course code').fill('GE2101'); await pf.get_by_label('Course name').fill('Methods & Practices in Geography')
        await pf.get_by_text('Unrestricted Electives',exact=True).last.click(); await pg.wait_for_timeout(300)
        await pg.screenshot(path='basic_dd.png')
        opts=await pf.locator('[role="option"]').all_inner_texts(); print('options',opts)
        await pf.locator('[role="option"]',has_text='Urban Studies').first.click(); await pg.wait_for_timeout(200)
        await pf.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(800)
        cards=[re.sub(r'\s+',' ',t) for t in await pf.locator('.stat-card').all_inner_texts()]; print(cards)
        await pf.locator('.stat-card',has_text='URBAN STUDIES').first.click(); await pg.wait_for_timeout(600)
        await pg.screenshot(path='basic_panel.png')
        print(errs)
        await b.close()
asyncio.run(main())
