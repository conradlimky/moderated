import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":900})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL+'#explore'); await pg.wait_for_timeout(2500)
        pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
        grp=pf.locator('[role="group"][aria-label="Programme type"] button')
        for i in range(await grp.count()):
            await grp.nth(i).click(); await pg.wait_for_timeout(400)
            items=await pf.locator('ul[role="list"] > li').evaluate_all("els=>els.map(e=>[+(getComputedStyle(e).order),(e.querySelector('h3,h2,[class*=font-semibold]')||e).innerText.split('\\n')[0]])")
            titles=[t for o,t in sorted(items,key=lambda x:x[0])] if any(o for o,_ in items) else [t for _,t in items]
            ok=titles==sorted(titles,key=lambda s:s.lower())
            print(await grp.nth(i).inner_text(), len(titles), 'sorted' if ok else 'NOT SORTED', titles[:6])
        print(errs); await b.close()
asyncio.run(main())
