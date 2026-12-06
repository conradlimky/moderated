import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
exec(open('removal2.py').read().split('async def run')[0])
async def setup(b, url, major, college=None):
    ctx=await b.new_context(viewport={"width":1440,"height":1000})
    await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
    pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
    prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],'pathways':[]}
    await pg.goto(url+'#home'); await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); await pg.reload(); await pg.wait_for_timeout(400)
    await pg.click('button[data-act="generate"]'); pf=await frame(pg); await pg.wait_for_timeout(1200)
    return ctx,pg,pf,errs
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for tag,url in [('old','file:///home/claude/out/moderated-nus.html'),('new',URL)]:
            ctx,pg,pf,errs=await setup(b,url,'computer-science')
            await pg.screenshot(path=f'v_{tag}_cols.png')
            await pf.get_by_role('button',name=re.compile('Rows')).click(); await pg.wait_for_timeout(500)
            await pg.screenshot(path=f'v_{tag}_rows.png')
            await pf.get_by_role('button',name=re.compile('Columns')).click(); await pg.wait_for_timeout(400)
            # edit dialog on a planned course
            await pf.locator('[data-code="CS2040S"]').first.hover(); await pf.locator('[aria-label="Edit CS2040S"]').first.click(force=True); await pg.wait_for_timeout(400)
            await pg.screenshot(path=f'v_{tag}_edit.png'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
            # add to waived
            await pf.locator('[aria-label="Add waived course"]').click(); await pg.wait_for_timeout(400)
            await pg.screenshot(path=f'v_{tag}_addwaived.png'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
            # details
            await pf.locator('[data-code="CS2040S"]').first.hover(); await pf.locator('[aria-label="Details for CS2040S"]').first.click(force=True); await pg.wait_for_timeout(600)
            await pg.screenshot(path=f'v_{tag}_detail.png'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
            print(tag,'errs',errs, 'dialog left open:', await pf.locator('[role="dialog"]').count())
            await ctx.close()
            ctx,pg,pf,errs=await setup(b,url,'business-analytics')
            await pf.locator('.stat-card',has_text=re.compile('ELECTIVES',re.I)).first.click(); await pg.wait_for_timeout(600)
            sec=pf.locator('section[id^="category-panel-"]').first; await sec.screenshot(path=f'v_{tag}_bza.png')
            print(tag,'bza errs',errs); await ctx.close()
        await b.close()
asyncio.run(main())
