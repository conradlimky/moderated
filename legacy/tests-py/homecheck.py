import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        for tag,url in [('old','file:///home/claude/out/moderated-nus.html'),('new','file:///home/claude/site/moderated-nus.html')]:
            ctx=await b.new_context(viewport={"width":1440,"height":1000})
            await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
            pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
            await pg.goto(url+'#home'); await pg.evaluate("()=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify({v:1,name:'Tan Ah Kow',matric:'2025-2026',majorId:'computer-science-nusc',degree:'Computer Science',doubleDegreeId:'business-computing',minorIds:[],pathways:[]}))}")
            await pg.reload(); await pg.wait_for_timeout(800)
            prof=await pg.evaluate("()=>JSON.parse(localStorage.getItem('moderated.profile'))")
            print(tag,'migrated:',prof.get('majorId'),prof.get('college'),prof.get('doubleDegreeId'),prof.get('secondDegree'))
            await pg.screenshot(path=f'h_{tag}.png')
            opts=await pg.evaluate("()=>[...document.querySelectorAll('#h-mi option')].filter(o=>o.disabled).map(o=>o.textContent)")
            print(tag,'disabled minors:',opts[:8])
            cols=await pg.evaluate("()=>[...document.querySelectorAll('#h-col option')].map(o=>o.textContent)")
            print(tag,'colleges:',cols)
            await pg.click('[data-tab="grades"]'); await pg.wait_for_timeout(1500)
            await pg.screenshot(path=f'g_{tag}.png')
            print(tag,'errors',errs)
            await ctx.close()
        await b.close()
asyncio.run(main())
