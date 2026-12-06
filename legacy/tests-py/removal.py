"""A removed course stays removed: after other edits, tab switches, Home changes and reloads."""
import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
import glob as _g; DEG={json.load(open(f))['id']:json.load(open(f))['label'] for f in _g.glob('/home/claude/site/planner/shared/data/degrees/*.json')}
async def frame(pg):
    for _ in range(200):
        fr=await pg.query_selector('#p-planner iframe'); pf=fr and await fr.content_frame()
        if pf and await pf.locator('[data-code]').count()>5: return pf
        await pg.wait_for_timeout(50)
async def codes(pf): return sorted(set(await pf.locator('[data-code]').evaluate_all("els=>els.map(e=>e.dataset.code)")))
async def run(b, major, college, waived=False):
    ctx=await b.new_context(viewport={"width":1440,"height":900})
    await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
    pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept())); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
    await pg.goto(URL+'#home'); await pg.wait_for_timeout(200)
    prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],'pathways':[]}
    await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof)
    await pg.reload(); await pg.wait_for_timeout(400)
    await pg.click('button[data-act="generate"]')
    pf=await frame(pg); await pg.wait_for_timeout(800)
    # the Grade Predictor has seen the plan
    await pg.click('[data-tab="grades"]'); await pg.wait_for_timeout(1200); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(500)
    before=await codes(pf)
    gone=[]
    for c in before[:3]:
        btn=pf.locator(f'[aria-label="Remove {c}"]').first
        await pf.locator(f'[data-code="{c}"]').first.hover(); await btn.click(force=True); gone.append(c); await pg.wait_for_timeout(300)
    wv=[]
    if waived:
        wb=pf.locator('[aria-label^="Remove waived "]')
        if await wb.count():
            lab=await wb.first.get_attribute('aria-label'); wv.append(lab.split()[-1]); await wb.first.click(force=True); await pg.wait_for_timeout(300)
    res={}
    res['now']=[c for c in gone if c in await codes(pf)]
    await pg.click('[data-tab="home"]'); await pg.wait_for_timeout(300); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(800)
    res['tab']=[c for c in gone if c in await codes(pf)]
    await pg.click('[data-tab="grades"]'); await pg.wait_for_timeout(1200); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(800)
    res['grades-tab']=[c for c in gone if c in await codes(pf)]
    await pg.reload(); pf=await frame(pg); await pg.wait_for_timeout(800)
    res['reload']=[c for c in gone if c in await codes(pf)]
    # a Home change reloads the planner on its data
    await pg.evaluate("()=>{const p=JSON.parse(localStorage.getItem('moderated.profile'));p.v=Date.now();p.matric='2025-2026';localStorage.setItem('moderated.profile',JSON.stringify(p))}")
    await pg.reload(); await pg.click('[data-tab="planner"]'); pf=await frame(pg); await pg.wait_for_timeout(1000)
    res['home-change']=[c for c in gone if c in await codes(pf)]
    if wv:
        txt=await pf.locator('body').inner_text(); res['waived-back']=[c for c in wv if re.search(r'\b'+c+r'\b', txt)]
    print(major, college, 'removed', gone, wv, 'came back:', res, 'errors', errs)
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for c in [('computer-science',None,True),('data-science-economics','NUS College',False),('business-administration',None,True)]: await run(b,*c)
        await b.close()
asyncio.run(main())
