import asyncio, sys, json, time
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
import glob as _g; DEG={json.load(open(f))['id']:json.load(open(f))['label'] for f in _g.glob('/home/claude/site/planner/shared/data/degrees/*.json')}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":900})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(URL+'#home'); await pg.evaluate("()=>localStorage.clear()")
        major='computer-science'
        prof={'v':1,'degree':DEG[major],'degreeLabel':DEG[major],'majorId':major,'college':'NUS College','matric':'2025-2026','minorIds':[],'pathways':[]}
        await pg.evaluate("p=>localStorage.setItem('moderated.profile',JSON.stringify(p))",prof); await pg.reload(); await pg.wait_for_timeout(500)
        print('decode ms', await pg.evaluate("()=>{const t=performance.now();for(let i=0;i<5;i++)decode(APPS.planner);return (performance.now()-t)/5}"))
        cdp=await ctx.new_cdp_session(pg)
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval',{'interval':200}); await cdp.send('Profiler.start')
        await pg.click('button[data-act="generate"]')
        for _ in range(400):
            fr=await pg.query_selector('#p-planner iframe'); pf=fr and await fr.content_frame()
            if pf and await pf.locator('[data-code]').count()>10 and not await pg.evaluate("()=>localStorage.getItem('moderated.generate')"): break
            await pg.wait_for_timeout(20)
        await pg.wait_for_timeout(300)
        prof=(await cdp.send('Profiler.stop'))['profile']
        nodes={n['id']:n for n in prof['nodes']}
        self_t={}
        dt=prof['timeDeltas']
        for s,d in zip(prof['samples'],dt):
            n=nodes[s]; k=(n['callFrame']['functionName'] or '(anon)')+' '+n['callFrame']['url'][-20:]+':'+str(n['callFrame']['lineNumber'])
            self_t[k]=self_t.get(k,0)+d
        # inclusive by function name
        parent={}
        for n in prof['nodes']:
            for c in n.get('children',[]): parent[c]=n['id']
        incl={}
        for s,d in zip(prof['samples'],dt):
            seen=set(); x=s
            while x in nodes:
                n=nodes[x]; k=(n['callFrame']['functionName'] or '(anon)')+':'+str(n['callFrame']['lineNumber'])+':'+str(n['callFrame']['columnNumber'])
                if k not in seen: incl[k]=incl.get(k,0)+d; seen.add(k)
                x=parent.get(x)
        tot=sum(dt)/1000
        print('total ms',tot)
        for k,v in sorted(self_t.items(),key=lambda x:-x[1])[:25]: print('self',round(v/1000),k)
        for k,v in sorted(incl.items(),key=lambda x:-x[1])[:45]: print('incl',round(v/1000),k)
        await b.close()
asyncio.run(main())
