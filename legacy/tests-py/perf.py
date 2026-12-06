"""Time from Home's Generate button to a ready planner; and a plain planner load."""
import asyncio, sys, re, json, time
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
import glob as _g; DEG={json.load(open(f))['id']:json.load(open(f))['label'] for f in _g.glob('/home/claude/site/planner/shared/data/degrees/*.json')}
async def run(b, major, college, second=None):
    ctx=await b.new_context(viewport={"width":1440,"height":900})
    await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
    pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(URL+'#home'); await pg.wait_for_timeout(200)
    prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],'pathways':[],**({'secondDegree':DEG[second],'doubleDegreeId':second} if second else {})}
    await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof)
    await pg.reload(); await pg.wait_for_timeout(500)
    t=time.time()
    await pg.click('button[data-act="generate"]')
    for _ in range(600):
        fr=await pg.query_selector('#p-planner iframe')
        pf=fr and await fr.content_frame()
        if pf and await pf.locator('.stat-card').count() and await pf.locator('[data-code]').count()>10: break
        await pg.wait_for_timeout(50)
    gen=time.time()-t
    t=time.time(); await pg.reload()
    for _ in range(600):
        fr=await pg.query_selector('#p-planner iframe'); pf=fr and await fr.content_frame()
        if pf and await pf.locator('.stat-card').count(): break
        await pg.wait_for_timeout(50)
    print(f'{major} {college} {second}: generate→ready {gen:.2f}s, reload→ready {time.time()-t:.2f}s')
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for c in [('computer-science',None),('data-science-economics','NUS College'),('business-administration','NUS College','computer-science')]: await run(b,*c)
        await b.close()
asyncio.run(main())
