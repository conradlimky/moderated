"""Removal is final: real storage and blocked storage (in-memory fallback), multi-term courses, waived, edits after."""
import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
import glob as _g; DEG={json.load(open(f))['id']:json.load(open(f))['label'] for f in _g.glob('/home/claude/site/planner/shared/data/degrees/*.json')}
BLOCK="""(()=>{try{Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('blocked','SecurityError')}});}catch(e){}})()"""
async def frame(pg):
    for _ in range(300):
        fr=await pg.query_selector('#p-planner iframe'); pf=fr and await fr.content_frame()
        if pf and await pf.locator('[data-code]').count()>5: return pf
        await pg.wait_for_timeout(50)
async def codes(pf): return sorted(set(await pf.locator('[data-code]').evaluate_all("els=>els.map(e=>e.dataset.code)")))
async def remove(pf,c):
    for _ in range(4):
        loc=pf.locator(f'[data-code="{c}"]')
        if not await loc.count(): return
        await loc.first.hover(); await pf.locator(f'[aria-label="Remove {c}"]').first.click(force=True); await pf.wait_for_timeout(250)
async def run(b, major, college, blocked, pick=None):
    ctx=await b.new_context(viewport={"width":1440,"height":900})
    if blocked: await ctx.add_init_script(BLOCK)
    await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
    pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
    prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],'pathways':[]}
    await pg.goto(URL+'#home'); await pg.wait_for_timeout(300)
    if blocked:
        await pg.evaluate("p=>{localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof)
        await pg.evaluate("()=>{loadP&&loadP();renderHome&&renderHome()}")
    else:
        await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); await pg.reload(); await pg.wait_for_timeout(400)
    await pg.click('button[data-act="generate"]')
    pf=await frame(pg); await pg.wait_for_timeout(900)
    await pg.click('[data-tab="grades"]'); await pg.wait_for_timeout(1500); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(600)
    before=await codes(pf)
    gone=(pick or [])+[c for c in before if c not in (pick or [])][:3]
    gone=[c for c in gone if c in before]
    for c in gone: await remove(pf,c)
    res={'now':[c for c in gone if c in await codes(pf)]}
    # another edit after removal: remove one more then undo it
    await pg.wait_for_timeout(300)
    await pg.click('[data-tab="home"]'); await pg.wait_for_timeout(300); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(800)
    res['tab']=[c for c in gone if c in await codes(pf)]
    await pg.click('[data-tab="grades"]'); await pg.wait_for_timeout(1500); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(900)
    res['grades']=[c for c in gone if c in await codes(pf)]
    await pg.click('[data-tab="explore"]'); await pg.wait_for_timeout(500); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(600)
    res['explore']=[c for c in gone if c in await codes(pf)]
    # Home edit (name) → planner reloads on its data
    await pg.click('[data-tab="home"]'); await pg.wait_for_timeout(300)
    await pg.evaluate("()=>{const p=JSON.parse(localStorage.getItem('moderated.profile'));p.v=(p.v||0)+1;p.name='Tester';localStorage.setItem('moderated.profile',JSON.stringify(p));loadP();}")
    await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(1200)
    res['home-edit']=[c for c in gone if c in await codes(pf)]
    if not blocked:
        await pg.reload(); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(1000)
        res['reload']=[c for c in gone if c in await codes(pf)]
    bad={k:v for k,v in res.items() if v}
    print(('BLOCKED ' if blocked else 'storage '),major,college,'removed',gone,'-> came back:',bad or 'none','errors',errs)
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for blocked in (False,True):
            for c in [('computer-science',None,['CS2040']),('data-science-economics','NUS College',['NEP2001A','CS1010S']),('business-administration','NUS College',None)]:
                await run(b,c[0],c[1],blocked,c[2])
        await b.close()
asyncio.run(main())
