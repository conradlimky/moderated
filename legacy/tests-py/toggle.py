"""Change the college on Home with a saved plan: buckets and automatic waivers follow; open panels."""
import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
URL='file:///home/claude/site/moderated-nus.html'
async def cards(pf): return [re.sub(r'\s+',' ',t) for t in await pf.locator('.stat-card').all_inner_texts()]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":900})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL+'#home'); await pg.wait_for_timeout(300)
        await pg.evaluate("()=>localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(300)
        await pg.click('#h-deg'); await pg.keyboard.type('Business Analytics'); await pg.keyboard.press('Enter')
        await pg.select_option('#h-col','NUS College'); await pg.wait_for_timeout(200)
        await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(2000)
        pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
        await pf.get_by_text(re.compile('example plan',re.I)).first.click(); await pg.wait_for_timeout(1500)
        print('BA+NUSC', await cards(pf))
        for col in ['', 'NUS College']:
            await pg.click('button[data-tab="home"]'); await pg.wait_for_timeout(300)
            await pg.select_option('#h-col', col); await pg.wait_for_timeout(300)
            await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(1500)
            st=await pf.evaluate("()=>{const p=JSON.parse(localStorage.getItem('studyplan:business-analytics'));const by={};for(const s of p.semesters)for(const m of s.modules)by[m.categoryId]=(by[m.categoryId]||0)+m.mcs;return [p.collegeId,(p.waivedModules||[]).map(m=>m.code+(m.autoSource?'*':'')),by]}")
            print('college ->',repr(col), st); print('   ', await cards(pf))
        # second degree: Business Administration, open each part
        await pg.click('button[data-tab="home"]'); await pg.wait_for_timeout(300)
        await pg.click('#h-deg2'); await pg.keyboard.type('Business Administration'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        print('home second sub:', await pg.locator('#h-deg2sub').inner_text())
        await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(1500)
        for name in ['BIZ Common','Business Function','Business Major','NUS College','SoC Common','BA Foundation']:
            await pf.locator('.stat-card',has_text=re.compile(name,re.I)).first.click(); await pg.wait_for_timeout(400)
            await pg.screenshot(path=f'/home/claude/test/r3/t_{name.replace(" ","_")}.png')
        print('BA+NUSC+BBA', await cards(pf))
        # unofficial pairing label on Home
        await pg.click('button[data-tab="home"]'); await pg.wait_for_timeout(300)
        await pg.fill('#h-deg2',''); await pg.click('#h-deg2'); await pg.keyboard.type('Information Security'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        print('home second sub:', await pg.locator('#h-deg2sub').inner_text())
        await pg.click('nav.tabs button[data-tab="planner"]'); await pg.wait_for_timeout(1500)
        print('BA+NUSC+IS', await cards(pf))
        await pf.locator('.stat-card',has_text=re.compile('Computing Foundation',re.I)).first.click(); await pg.wait_for_timeout(400)
        await pg.screenshot(path='/home/claude/test/r3/t_unofficial.png')
        print('ERR',errs)
        await b.close()
asyncio.run(main())
