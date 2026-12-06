import asyncio, sys, re, json
from playwright.async_api import async_playwright
sys.path.insert(0,'/home/claude/test')
from helpers import ML
exec(open('visual.py').read().split('async def main')[0])
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        ctx,pg,pf,errs=await setup(b,URL,'computer-science')
        # 1. edit → Waived
        await pf.locator('[data-code="IS1108"]').first.hover(); await pf.locator('[aria-label="Edit IS1108"]').first.click(force=True); await pg.wait_for_timeout(300)
        await pf.get_by_text('Y1S1',exact=True).last.click(); await pg.wait_for_timeout(200)
        print('semester options', await pf.locator('[role="option"]').all_inner_texts())
        await pf.locator('[role="option"]',has_text='Waived').first.click(); await pf.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(500)
        waived=[(await x.get_attribute('aria-label')).split()[-1] for x in await pf.locator('[aria-label^="Remove waived "]').all()]
        print('waived now', waived, 'IS1108 still planned:', await pf.locator('[data-code="IS1108"]').count())
        # 2. add to a semester through the shared dialog (custom course)
        await pf.locator('[aria-label="Add module to Y1S2"]').click(); await pg.wait_for_timeout(300)
        await pf.get_by_role('button',name=re.compile('NUSMods doesn')).click()
        await pf.get_by_label('Course code').fill('XX1234'); await pf.get_by_role('button',name='Add',exact=True).click(); await pg.wait_for_timeout(400)
        print('XX1234 added:', await pf.locator('[data-code="XX1234"]').count())
        # 3. Y1S1 cap message comes from the same dialog
        await pf.locator('[aria-label="Add module to Y1S1"]').click(); await pg.wait_for_timeout(300)
        await pf.get_by_role('button',name=re.compile('NUSMods doesn')).click()
        await pf.get_by_label('Course code').fill('YY1234'); await pf.get_by_label('Units (AU)').fill('12'); await pf.get_by_role('button',name='Add',exact=True).click(); await pg.wait_for_timeout(300)
        print('cap error shown:', await pf.get_by_text('Y1S1 max is 26 AU.').count())
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        # 4. waived edit → move to a semester
        await pf.locator('[aria-label="Edit IS1108"]').first.click(force=True); await pg.wait_for_timeout(300)
        await pf.get_by_text('Waived',exact=True).last.click(); await pg.wait_for_timeout(200)
        await pf.locator('[role="option"]',has_text='Y2S1').first.click(); await pf.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(500)
        print('IS1108 back in plan:', await pf.locator('[data-code="IS1108"]').count(), 'errors', errs)
        await ctx.close(); await b.close()
asyncio.run(main())
