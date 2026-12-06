"""Load the user's saved data (legacy ids) into old and new builds and compare every card."""
import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
snap={k:v for k,v in json.load(open('/tmp/preset/snap.json')).items() if not k.startswith('moderated.list.')}
BUILDS={'old':'file:///home/claude/out/moderated-nus.html','new':'file:///home/claude/site/moderated-nus.html'}
async def cards(b,url):
    ctx=await b.new_context(viewport={"width":1440,"height":900})
    await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
    pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
    await pg.goto(url+'#home'); await pg.wait_for_timeout(300)
    await pg.evaluate("d=>{localStorage.clear();for(const[k,v]of Object.entries(d))localStorage.setItem(k,v)}",snap)
    await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(2500)
    pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
    out=[re.sub(r'\s+',' ',t) for t in await pf.locator('.stat-card').all_inner_texts()]
    waived=await pf.evaluate("()=>{const k=Object.keys(localStorage).find(k=>/^studyplan:(computer-science)/.test(k));const p=JSON.parse(localStorage.getItem(k));return [k,p.collegeId,p.doubleDegreeId,(p.waivedModules||[]).map(m=>m.code+':'+m.categoryId+(m.autoSource?'*':''))]}")
    keys=await pf.evaluate("()=>Object.keys(localStorage).filter(k=>/autoWaived|ddpWaived|focusAreas|bbaMajors|migrated/.test(k)).sort()")
    await pg.screenshot(path=f'/home/claude/test/r3/{url.split("/")[-2]}_cards.png')
    await ctx.close()
    return out,waived,keys,errs
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for name,url in BUILDS.items():
            out,w,k,e=await cards(b,url)
            print('==',name); [print('  ',c) for c in out]; print('  waived',w); print('  keys',k); print('  ERR',e)
        await b.close()
asyncio.run(main())
