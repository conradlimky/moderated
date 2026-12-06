"""Generate again and again in one session (different degrees, same degree): does the planner get slower?"""
import asyncio, sys, json, time
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
import glob as _g; DEG={json.load(open(f))['id']:json.load(open(f))['label'] for f in _g.glob('/home/claude/site/planner/shared/data/degrees/*.json')}
SEQ=['computer-science','business-administration','computer-science','economics','law','computer-science','mechanical-engineering','computer-science','data-science-economics','computer-science']
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":900})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(URL+"#home"); await pg.evaluate("()=>localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(3000)
        for i,major in enumerate(SEQ):
            prof={'v':i+1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':'NUS College' if i%2 else None,'matric':'2025-2026','minorIds':[],'pathways':[]}
            await pg.click('[data-tab="home"]')
            await pg.evaluate("p=>{localStorage.setItem('moderated.profile',JSON.stringify(p));loadP();renderHome();}",prof)
            await pg.wait_for_timeout(200)
            t=time.time(); await pg.click('button[data-act="generate"]')
            for _ in range(600):
                left=await pg.evaluate("()=>localStorage.getItem('moderated.generate')")
                fr=await pg.query_selector('#p-planner iframe'); pf=fr and await fr.content_frame()
                n=pf and await pf.locator('[data-code]').count()
                if not left and n and n>10: break
                await pg.wait_for_timeout(25)
            dt=time.time()-t
            size=await pg.evaluate("()=>{let n=0,k=0;for(let i=0;i<localStorage.length;i++){const x=localStorage.key(i);n+=(localStorage.getItem(x)||'').length;k++}return [k,n]}")
            print(i,major,f'{dt:.2f}s','keys/bytes',size)
            await pg.click('[data-tab="grades"]'); await pg.wait_for_timeout(800)
        await b.close()
asyncio.run(main())
