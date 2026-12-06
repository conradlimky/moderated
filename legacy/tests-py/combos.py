"""Every degree x college x second degree x NOC case: example plan loads, no errors, card sums add up."""
import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
import glob as _g; DEG={json.load(open(f))['id']:json.load(open(f))['label'] for f in _g.glob('/home/claude/site/planner/shared/data/degrees/*.json')}
CASES=[('computer-science',None,None,None),('computer-science','NUS College',None,None),('business-analytics',None,None,None),
 ('business-analytics','NUS College',None,None),('business-ai-systems','NUS College',None,None),('information-security',None,None,None),
 ('information-security','NUS College',None,None),('artificial-intelligence',None,None,None),('data-science-economics',None,None,None),
 ('data-science-economics','NUS College',None,None),('business-administration',None,None,None),('business-administration','NUS College',None,None),
 ('computer-science',None,'business-administration',None),('computer-science','NUS College','business-administration',None),
 ('computer-science',None,'mathematics',None),('artificial-intelligence','NUS College','mathematics',None),
 ('business-analytics','NUS College','business-administration',None),('computer-science','NUS College','business-ai-systems',None),
 ('business-administration','NUS College','computer-science',None),('data-science-economics','NUS College','mathematics',None),
 ('computer-science','NUS College',None,'noc'),('computer-science','Tembusu College',None,None),('business-analytics','Acacia College',None,None),
 ('data-science-economics','Ridge View Residential College',None,None),('business-administration','College of Alice & Peter Tan',None,None),
 ('information-security','Residential College 4','business-administration',None),('mathematics',None,None,None),('mathematics','NUS College','computer-science',None)]
CASES+=[('economics','NUS College',None,None,{'minorIds':['psychology']}),('psychology',None,None,None,{'secondMajorId':'economics'}),
 ('history','Tembusu College',None,None),('life-sciences','Ridge View Residential College',None,None),('physics',None,None,None,{'minorIds':['chemistry','mathematics']}),
 ('mechanical-engineering',None,None,None),('electrical-engineering','NUS College',None,None),('civil-engineering','Residential College 4',None,None),
 ('computer-engineering',None,'business-administration',None),('chemical-engineering',None,'economics',None),('architecture','NUS College',None,None),
 ('industrial-design',None,None,None,{'minorIds':['innovation-and-design']}),('accountancy',None,None,None),('accountancy','NUS College','computer-science',None),
 ('real-estate',None,None,None,{'minorIds':['statistics']}),('law',None,None,None),('law',None,'economics',None),('economics',None,'law',None),
 ('nursing','Tembusu College',None,None),('pharmacy',None,None,None),('violin-performance',None,None,None),('audio-arts-and-sciences','NUS College',None,None),
 ('geography',None,None,None,{'secondMajorId':'communications-and-new-media','minorIds':['french-language-studies']}),
 ('statistics','NUS College',None,None,{'secondMajorId':'computing-sciences'}),('business-administration',None,None,None,{'secondMajorId':'computer-science'})]
only=sys.argv[1:] and [int(i) for i in sys.argv[1:]]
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
    await pg.click('button[data-act="generate"]'); await pg.wait_for_timeout(2500)
    pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
    pass
    cards=[re.sub(r'\s+',' ',t) for t in await pf.locator('.stat-card').all_inner_texts()]
    total=re.sub(r'\s+',' ',(await pf.locator('.total-hero').first.inner_text()) if await pf.locator('.total-hero').count() else '')
    dens=[int(m.group(1)) for c in cards for m in [re.search(r'/ (\d+)',c)] if m]
    tden=re.search(r'/ (\d+)',total)
    ok=tden and sum(dens)==int(tden.group(1))
    full=[c for c in cards if (m:=re.search(r'(\d+)/ (\d+)',c)) and m.group(1)!=m.group(2)]
    tn=re.sub(r'\s','',total.split('/')[0]); ok=ok and not full and tden and tn==tden.group(1)
    await pg.screenshot(path=f'/home/claude/test/r3/c{i:02d}.png')
    print(f'#{i} {major} | {college} | {second} | {noc} | {more}', 'OK' if ok and not errs else 'CHECK')
    print('   total:',total[:90]); [print('   ',c[:110]) for c in cards]
    if errs: print('   ERR',errs)
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for i,c in enumerate(CASES):
            if only and i not in only: continue
            await run(b,i,c)
        await b.close()
asyncio.run(main())
