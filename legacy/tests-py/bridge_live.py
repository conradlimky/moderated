import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
exec(open('removal2.py').read().split('async def run')[0])
async def wcodes(pf): return [ (await x.get_attribute('aria-label')).split()[-1] for x in await pf.locator('[aria-label^="Remove waived "]').all()]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":900})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        major='computer-science'
        prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':None,'matric':'2025-2026','minorIds':[],'pathways':[]}
        await pg.goto(URL+'#home'); await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); await pg.reload(); await pg.wait_for_timeout(400)
        await pg.click('button[data-act="generate"]'); pf=await frame(pg); await pg.wait_for_timeout(900)
        print('start', await wcodes(pf))
        # rename a UE placeholder to LSM1111 (needs A-level biology or LSM1301) through the edit dialog
        await pf.locator('[data-code="UE0001"]').first.hover(); await pf.locator('[aria-label="Edit UE0001"]').first.click(force=True); await pg.wait_for_timeout(300)
        await pf.get_by_label('Course code').fill('LSM1111'); await pf.get_by_label('Course name').fill('Molecular Biology'); await pf.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(600)
        print('after adding LSM1111', await wcodes(pf))
        await pf.locator('[aria-label="Remove waived LSM1301"]').first.click(force=True); await pg.wait_for_timeout(400)
        await pg.click('[data-tab="home"]'); await pg.wait_for_timeout(200); await pg.click('[data-tab="planner"]'); await pg.wait_for_timeout(600)
        print('after removing LSM1301 + tab', await wcodes(pf))
        await pg.reload(); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(900)
        print('after reload', await wcodes(pf))
        await remove(pf,'LSM1111'); await pg.wait_for_timeout(400)
        print('after removing LSM1111', await wcodes(pf), errs)
        await b.close()
asyncio.run(main())
