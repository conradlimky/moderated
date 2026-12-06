import asyncio, sys, re
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":1000})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL+'#home'); await pg.evaluate("()=>localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(300)
        await pg.click('#h-deg'); await pg.keyboard.type(sys.argv[1]); await pg.keyboard.press('Enter')
        if len(sys.argv)>3: await pg.click('#h-deg2'); await pg.keyboard.type(sys.argv[3]); await pg.keyboard.press('Enter')
        await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(2000)
        pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
        await pf.get_by_text(re.compile('example plan',re.I)).first.click(); await pg.wait_for_timeout(1500)
        await pf.locator('.stat-card',has_text=re.compile(sys.argv[2],re.I)).first.click(); await pg.wait_for_timeout(500)
        await pf.locator('section[id^="category-panel"], [id^="double-degree-"]').first.scroll_into_view_if_needed()
        await pg.screenshot(path=f'/home/claude/test/r3/pp_{sys.argv[2].replace(" ","_")}.png'); print('ERR',errs)
        await b.close()
asyncio.run(main())
