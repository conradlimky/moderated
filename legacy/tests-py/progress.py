import asyncio, sys, json, glob
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
exec(open('removal2.py').read().split('async def run')[0])
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx=await b.new_context(viewport={"width":1440,"height":1000})
        await ctx.route(lambda u: ("nusmods" in u or "fonts.g" in u), lambda r: r.fulfill(json=ML,headers={"access-control-allow-origin":"*"}) if "moduleList" in r.request.url else r.abort())
        pg=await ctx.new_page(); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)[:200]))
        major='computer-science'
        prof={'v':1,'degree':DEG[major],'majorId':major,'college':None,'matric':'2025-2026','minorIds':[],'pathways':[]}
        await pg.goto(URL+'#home'); await pg.evaluate("p=>{localStorage.clear();localStorage.setItem('moderated.profile',JSON.stringify(p))}",prof); await pg.reload(); await pg.wait_for_timeout(400)
        await pg.click('button[data-act="generate"]'); pf=await frame(pg); await pg.wait_for_timeout(1000)
        await pg.click('[data-tab="progress"]'); await pg.wait_for_timeout(2500)
        await pg.screenshot(path='prog_top.png',full_page=False)
        h=await pf.evaluate("()=>document.body.scrollHeight")
        await pg.set_viewport_size({"width":1440,"height":min(h+120,3200)}); await pg.wait_for_timeout(800)
        await pg.screenshot(path='prog_full.png')
        txt=await pf.locator('section').first.inner_text()
        print('buttons:', await pf.get_by_role('button',name='Semester',exact=True).count(), await pf.get_by_role('button',name='Discipline',exact=True).count(), await pf.get_by_text('Semester Load').count(), await pf.get_by_text('Cumulative Mastery').count(), '| toggles Network/River:', await pf.get_by_role('button',name='Network',exact=True).count())
        geo=await pf.evaluate('''()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Discipline');const box=b.closest('.rounded-3xl');const r=box.getBoundingClientRect(),q=b.getBoundingClientRect();const chip=box.querySelector('span.rounded-full').getBoundingClientRect();const svg=box.querySelector('svg').getBoundingClientRect();return {boxTop:r.top,chipTop:chip.top,svgTop:svg.top,svgBottom:svg.bottom,btnBottom:q.bottom,btnRight:q.right,boxBottom:r.bottom,boxRight:r.right}}''')
        print('geometry', geo)
        await pf.get_by_role('button',name='Discipline',exact=True).click(); await pg.wait_for_timeout(600)
        print('Discipline pressed:', await pf.get_by_role('button',name='Discipline',exact=True).get_attribute('aria-pressed'))
        print('has tiles:', any(t in txt for t in ['Total AUs','Modules Mapped','Requirements Met']), '| legend prose:', 'Hover a discipline' in txt, '| River title:', '\nRiver\n' in txt, errs)
        # Explore NOC card
        await pg.click('[data-tab="explore"]'); await pg.wait_for_timeout(800)
        await pf.get_by_role('button',name='Global pathways').click(); await pg.wait_for_timeout(400)
        print('NOC waiver line:', await pf.get_by_text('Waives').count())
        noc=pf.locator('li',has_text='NUS Overseas Colleges').first
        await noc.get_by_role('button').last.click(); await pg.wait_for_timeout(800)
        await pg.screenshot(path='prog_noc.png')
        print('after NOC action, waiver text:', await pf.get_by_text('Waives').count(), await pf.get_by_text('MCE').count())
        await b.close()
asyncio.run(main())
