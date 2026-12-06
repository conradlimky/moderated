"""Open every card for several setups with the real NUSMods course list; screenshot each panel."""
import asyncio, sys, re, json
from playwright.async_api import async_playwright
URL='file:///home/claude/site/moderated-nus.html'
ML=[{'moduleCode':k,'title':v,'semesters':[1,2]} for k,v in json.load(open('/tmp/nusmods2526.json')).items()]
snap={k:v for k,v in json.load(open('/tmp/preset/snap.json')).items() if not k.startswith('moderated.list.')}
import glob as _g; DEG={json.load(open(f))['id']:json.load(open(f))['label'] for f in _g.glob('/home/claude/site/planner/shared/data/degrees/*.json')}
async def setup(pg, case):
    if case=='user':
        await pg.evaluate("d=>{localStorage.clear();for(const[k,v]of Object.entries(d))localStorage.setItem(k,v)}",snap); return False
    major,college,second=case
    prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':college,'matric':'2025-2026','minorIds':[],'pathways':[],**({'secondDegree':DEG[second],'doubleDegreeId':second} if second else {})}
    await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); return True
async def main():
    cases={'user':'user','bba':('business-administration',None,None),'ba':('business-analytics','NUS College',None),'ai':('artificial-intelligence',None,None)}
    only=sys.argv[1:] or list(cases)
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for name in only:
            ctx=await b.new_context(viewport={"width":1440,"height":1100})
            await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
            pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
            await pg.goto(URL+'#home'); await pg.wait_for_timeout(200)
            fresh=await setup(pg,cases[name]); await pg.reload(); await pg.wait_for_timeout(300)
            await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(2000)
            pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
            if fresh: await pf.get_by_text(re.compile('example plan',re.I)).first.click(); await pg.wait_for_timeout(1500)
            n=await pf.locator('.stat-card').count()
            for i in range(n):
                card=pf.locator('.stat-card').nth(i); label=(await card.inner_text()).split('\n')[0]
                await card.click(); await pg.wait_for_timeout(700)
                panel=pf.locator('section[id^="category-panel"]').first
                if await panel.count():
                    await panel.screenshot(path=f'/home/claude/test/r3/a_{name}_{i}.png')
                    txt=await panel.inner_text()
                    bad=[w for w in ['Not planned','Not on your plan','you could take','none planned','None planned'] if w in txt]
                    print(name,i,label,'BAD:'+','.join(bad) if bad else '')
                await card.click(); await pg.wait_for_timeout(150)
            print(name,'ERR',errs); await ctx.close()
        await b.close()
asyncio.run(main())
