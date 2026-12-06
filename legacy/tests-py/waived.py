import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
exec(open('removal2.py').read().split('async def run')[0])
async def wcodes(pf): return [ (await x.get_attribute('aria-label')).split()[-1] for x in await pf.locator('[aria-label^="Remove waived "]').all()]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for major,college in [('data-science-economics',None),('business-administration','NUS College'),('life-sciences',None),('physics',None)]:
            ctx=await b.new_context(viewport={"width":1440,"height":900})
            await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
            pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
            prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],'pathways':[]}
            await pg.goto(URL+'#home'); await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); await pg.reload(); await pg.wait_for_timeout(400)
            await pg.click('button[data-act="generate"]'); pf=await frame(pg); await pg.wait_for_timeout(900)
            w0=await wcodes(pf)
            for c in w0:
                await pf.locator(f'[aria-label="Remove waived {c}"]').first.click(force=True); await pg.wait_for_timeout(250)
            # another edit, tab switches, reload
            cs=await codes(pf); await remove(pf,cs[-1])
            await pg.click('[data-tab="grades"]'); await pg.wait_for_timeout(1200); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(600)
            a=await wcodes(pf)
            await pg.reload(); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(900)
            r=await wcodes(pf)
            print(major,college,'waived',w0,'after tabs',a,'after reload',r,errs)
            await ctx.close()
        await b.close()
asyncio.run(main())
