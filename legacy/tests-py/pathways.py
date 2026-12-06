import asyncio, sys
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":900})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        await pg.goto('file:///home/claude/site/moderated-nus.html#explore'); await pg.wait_for_timeout(2500)
        pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
        await pf.get_by_role('button',name='Global pathways').click(); await pg.wait_for_timeout(500)
        await pf.locator('ul[role="list"]').first.screenshot(path='pw_cards.png')
        await pf.get_by_role('button',name='Details',exact=False).first.click(); await pg.wait_for_timeout(500)
        await pg.screenshot(path='pw_detail.png'); print(errs)
        await b.close()
asyncio.run(main())
