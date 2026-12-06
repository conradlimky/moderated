import asyncio, sys, re, json
from playwright.async_api import async_playwright
URL='file:///home/claude/site/moderated-nus.html'
ML=[{'moduleCode':k,'title':v,'semesters':[1,2]} for k,v in json.load(open('/tmp/nusmods2526.json')).items()]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":1100})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(URL+'#home'); await pg.evaluate("()=>localStorage.clear()")
        prof={'v':1,'degree':'Computer Science','degreeLabel':'Computer Science','majorId':'computer-science','matric':'2025-2026','secondMajorId':'mathematics','minorIds':['statistics'],'pathways':[]}
        await pg.evaluate("p=>localStorage.setItem('moderated.profile',JSON.stringify(p))",prof); await pg.reload(); await pg.wait_for_timeout(300)
        await pg.click('button[data-act="generate"]'); await pg.wait_for_timeout(2500)
        pf=await (await pg.query_selector('#p-planner iframe')).content_frame()
        d=await pf.evaluate("()=>{const p=JSON.parse(localStorage.getItem('studyplan:computer-science'));const out={};for(const s of p.semesters)for(const m of s.modules)(out[m.categoryId]=out[m.categoryId]||[]).push(m.code+':'+m.mcs);return out}")
        for k,v in d.items(): print('   ',k,' '.join(v))
        print([re.sub(r'\s+',' ',t) for t in await pf.locator('.stat-card').all_inner_texts()])
        for name in ['2nd Major','Minor']:
            await pf.locator('.stat-card',has_text=name).first.click(); await pg.wait_for_timeout(600)
            print('dialogs', await pf.locator('[role=dialog]').count())
            await pf.locator('section[id^="category-panel"]').first.screenshot(path=f'/home/claude/test/r3/sm_{name[:3]}.png')
            await pf.locator('.stat-card',has_text=name).first.click(); await pg.wait_for_timeout(200)
        print('ERR',errs); await b.close()
asyncio.run(main())
