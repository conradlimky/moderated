import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
exec(open('removal2.py').read().split('async def run')[0])
async def shot(b, url, major, college, second, card, name):
    ctx=await b.new_context(viewport={"width":1440,"height":1300})
    await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
    pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
    prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],'pathways':[],**({'secondDegree':DEG[second],'doubleDegreeId':second} if second else {})}
    await pg.goto(url+'#home'); await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); await pg.reload(); await pg.wait_for_timeout(400)
    await pg.click('button[data-act="generate"]'); pf=await frame(pg); await pg.wait_for_timeout(1200)
    await pf.locator('.stat-card',has_text=card).first.click(); await pg.wait_for_timeout(700)
    sec=pf.locator('section[id^="category-panel-"]').first
    await sec.screenshot(path=f'{name}.png')
    chips=await pf.locator('.pick-chip').all_inner_texts()
    print(name, [re.sub(r'\s+',' ',c) for c in chips], errs)
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for tag,url in [('old','file:///home/claude/out/moderated-nus.html'),('new',URL)]:
            await shot(b,url,'computer-science',None,None,'BREADTH','fa_'+tag)
            await shot(b,url,'business-administration',None,None,'BUSINESS MAJOR','bm_'+tag)
            await shot(b,url,'computer-science',None,'business-administration','BUSINESS MAJOR','ddp_'+tag)
        await b.close()
asyncio.run(main())
