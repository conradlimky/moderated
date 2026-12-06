"""Home's generate request is consumed (never left to fire later) and how long the planner takes."""
import asyncio, sys, re, json, time
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
src=open('/home/claude/test/r3/combos.py').read(); exec(src[:src.index('only=')])
async def run(b,i,case):
    major,college,second,noc,*more=case
    more=more[0] if more else {}
    ctx=await b.new_context(viewport={"width":1440,"height":900})
    await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
    pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
    await pg.goto(URL+'#home'); await pg.wait_for_timeout(200)
    prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],
          'pathways':['noc'] if noc else [],**({'secondDegree':DEG[second],'doubleDegreeId':second} if second else {}),**more}
    await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof)
    await pg.reload(); await pg.wait_for_timeout(300)
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    t=time.time(); await pg.click('button[data-act="generate"]')
    for _ in range(400):
        left=await pg.evaluate("()=>localStorage.getItem('moderated.generate')")
        fr=await pg.query_selector('#p-planner iframe'); pf=fr and await fr.content_frame()
        n=pf and await pf.locator('[data-code]').count()
        if not left and n and n>10: break
        await pg.wait_for_timeout(25)
    dt=time.time()-t
    await pg.wait_for_timeout(1500)
    left=await pg.evaluate("()=>localStorage.getItem('moderated.generate')")
    print(f'#{i:02d} {major}|{college}|{second}|{more}', 'LINGERS' if left else 'ok', f'{dt:.2f}s', errs or '')
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for i,c in enumerate(CASES): await run(b,i,c)
        await b.close()
asyncio.run(main())
