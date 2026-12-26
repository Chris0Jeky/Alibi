"""A shown hint step leaves the board in view, marks its squares there, and long reasons come step by step."""
import os
from playwright.sync_api import expect, sync_playwright

URL = os.environ.get('ALIBI_URL', 'http://127.0.0.1:8797').rstrip('/')
SHOTS = os.environ.get('HINT_SHOTS')
LONG = ['curated-scene-05', 'interlock-trail-09', 'interlock-aquarium-06', 'bellweather-witness-03', 'stroke-witness-last']
SHORT = ['sudoku-06', 'nonogram-01', 'binary-01', 'lightup-01', 'bridges-01', 'network-01', 'aquarium-01', 'dossier-01']
AQUARIUM = ['interlock-aquarium-06', 'aquarium-01']
SEEN = """() => {
  const sheet = document.querySelector('dialog[open]').getBoundingClientRect(), shown = (e) => {
    const r = e.getBoundingClientRect();
    return r.top >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 &&
      !(r.right > sheet.left + 1 && r.bottom > sheet.top + 1);
  };
  const { puzzle: p } = AlibiDiagnostics.getCurrent(), at = (list) => [...list].map((e) => +e.dataset.cell).sort((a, b) => a - b);
  const text = document.querySelector('.hint-told').textContent.replace(/box at \\w+/g, ''), buttons = [...document.querySelectorAll('dialog[open] .btn')];
  const words = [...text.matchAll(/\\b([A-Z])(\\d+)\\b/g)].map((m) => (m[2] - 1) * p.size + m[1].charCodeAt(0) - 65);
  const marks = [...document.querySelectorAll('.hint-at, .hint-if, .cell.hint-focus')];
  return { solid: at(document.querySelectorAll('.hint-at')), all: at(document.querySelectorAll('.hint-at, .hint-if')), text,
    words: [...new Set(words)].sort((a, b) => a - b), marks: marks.length, hidden: marks.filter((e) => !shown(e)).map((e) => e.id),
    sheet: [sheet.left, sheet.top, sheet.right, sheet.bottom], inside: sheet.bottom <= innerHeight + 1 && sheet.top >= 0,
    buttons: buttons.filter((e) => e.offsetParent).every((e) => e.getBoundingClientRect().bottom <= sheet.bottom + 1),
    focus: sheet.width && document.activeElement.matches('dialog[open] .btn[aria-describedby="hint-told"]'),
    wide: document.documentElement.scrollWidth > innerWidth + 1 };
}"""


def check(value, label, found=''):
    assert value, (label, found)
    print('PASS', label, flush=True)


def hint_value(page):
    return page.evaluate('() => { const c = AlibiDiagnostics.getCurrent(); return AlibiCore.insights.hint(c.puzzle, c.state).mark.value; }')


def shoot(page, name):
    if SHOTS:
        page.screenshot(path=os.path.join(SHOTS, name + '.png'))


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--no-sandbox'])
    errors = []
    for width, height in [(390, 763), (360, 640), (844, 390), (1280, 800)]:
        phone = width < 1000
        context = browser.new_context(
            viewport={'width': width, 'height': height}, is_mobile=phone, has_touch=phone,
            service_workers='block', reduced_motion='reduce',
        )
        context.route(lambda url: not url.startswith(URL), lambda route: route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '/')
        page.wait_for_function('() => Boolean(window.AlibiDiagnostics)')
        for puzzle in LONG + SHORT:
            page.evaluate('(id) => { location.hash = `#/play/${id}@1`; }', puzzle)
            page.wait_for_function('(id) => AlibiDiagnostics.getCurrent()?.puzzle.id === id', arg=puzzle)
            page.wait_for_timeout(500)
            if page.locator('dialog[open]').count():  # The lesson of a family met for the first time.
                page.keyboard.press('Escape')
                page.locator('dialog[open]').wait_for(state='detached')
            page.locator('[data-action="hint"]:visible, [data-tb="hint"]:visible').first.click()
            sheet, name = page.locator('dialog[open]'), f'{width}x{height}, {puzzle}: '
            sheet.get_by_text('Show the step', exact=True).click()
            told = sheet.locator('.hint-told')
            expect(told).to_be_visible()
            shoot(page, f'{puzzle}-{width}-1')
            seen = page.evaluate(SEEN)
            check(seen['focus'], name + 'the focus is on a button that reads the step out', seen)
            steps = sheet.locator('.hint-turn').count()
            check(bool(steps) or puzzle in SHORT, name + 'a long reason comes in steps')
            last = int(sheet.locator('.hint-count').inner_text().split()[-1]) if steps else 1
            next_step, texts = sheet.locator('.hint-turn .btn').last, []
            for k in range(last):
                seen = page.evaluate(SEEN)
                # A list of accounts can be taller than a small screen; then the first ones stay in view.
                label = f'{name}step {k + 1} of {last} '
                check(seen['inside'] and seen['buttons'] and not seen['wide'] and (not seen['hidden'] or 'witness' in puzzle and height < 700 and len(seen['hidden']) < seen['marks']), label + 'covers no marked square and no button', seen)
                if puzzle in AQUARIUM:
                    check(seen['marks'] and not seen['all'], label + 'keeps the marks of its tank', seen)
                else:
                    check(set(seen['words']) <= set(seen['all']), label + 'marks the squares it names', seen)
                    if 'witness' in puzzle:  # Its accounts are marked, not squares.
                        numbers = page.locator('.statement.hint-if .speaker').all_inner_texts()
                        told_of = seen['text'].split('account', 1)[1].split(' would')[0].lstrip('s ').split(', ') if ' would be true' in seen['text'] and 'no account' not in seen['text'] else []
                        check([n.split(' ')[1] for n in numbers] == told_of, label + 'marks the accounts it names', [numbers, told_of])
                    elif k == last - 1:
                        check(seen['solid'], label + 'has a solid edge where something goes', seen)
                    if 'While supposing' in seen['text']:
                        check(len(seen['solid']) == 1 and seen['solid'][0] in seen['words'], label + 'keeps the supposed square', seen)
                texts.append(seen['text'])
                if k in (6, last - 1) and k:
                    shoot(page, f'{puzzle}-{width}-{k + 1}')
                if k < last - 1:
                    expect(sheet.locator('.hint-count')).to_have_text(f'{k + 1} of {last}')
                    next_step.press('Enter')
            if steps:
                check(len(set(texts)) == last, name + f'{last} steps, one at a time')
                if puzzle == 'curated-scene-05':
                    check(any('While supposing' in t for t in texts), name + 'a supposition is kept in mind')
                sheet.get_by_role('button', name='Back', exact=True).click()
                check(page.evaluate(SEEN)['text'] == texts[-2], name + 'Back tells the step before again')
                next_step.click()
                page.wait_for_timeout(400)
                sheet.get_by_role('button', name='Back to the board', exact=True).click()
            else:
                page.keyboard.press('Escape')
            expect(sheet).to_have_count(0)
            expect(page.locator('.hint-at, .hint-if')).to_have_count(0)
            check(True, name + 'closing it clears the marks')
        # A hint about the second grid of an Alibi file opens that grid.
        page.evaluate('() => { location.hash = "#/play/dossier-01@1"; }')
        page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "dossier-01"')
        for turn in range(40):
            page.locator('[data-action="hint"]:visible').first.click()
            page.locator('dialog.hint-walk, dialog[open] .hint-step').first.wait_for()
            page.get_by_text('Show the step', exact=True).click()
            page.locator('.hint-told').wait_for()
            marked = page.locator('.logic-cell.hint-at')
            expect(marked).to_have_count(1)
            cell = int(marked.get_attribute('data-cell'))
            told_yes = hint_value(page)
            page.keyboard.press('Escape')
            if cell >= page.evaluate('() => AlibiDiagnostics.getCurrent().puzzle.size ** 2'):
                break
            for _ in range(1 if told_yes else 2):
                page.locator(f'#mark-{cell}').click()
        size = page.evaluate('() => AlibiDiagnostics.getCurrent().puzzle.size')
        check(cell >= size * size, f'{width}x{height}: a hint about the second grid opens it', [turn, cell])
        # Its last step: one question in the same words on the page and in the hint, and no reveal, as nothing is left.
        for turn in range(60 if width == 390 else 0):
            for _ in range(1 if told_yes else 2):
                page.locator(f'#mark-{cell}').click()
            page.locator('[data-action="hint"]:visible').first.click()
            sheet = page.locator('dialog[open]')
            page.get_by_text('Show the step', exact=True).click()
            page.locator('.hint-told').wait_for()
            if sheet.locator('.deduction-title').inner_text() == 'Name the person':
                break
            cell, told_yes = int(page.locator('.logic-cell.hint-at').get_attribute('data-cell')), hint_value(page)
            page.keyboard.press('Escape')
        if width == 390:
            question = page.locator('.accusation h3').inner_text()
            check('Who carried the' in question and question in sheet.locator('.hint-told').inner_text(), 'the last hint of a record asks what the page asks', question)
            expect(sheet.get_by_role('button', name='Reveal one step', exact=True)).to_have_count(0)
            shoot(page, 'record-last-390')
            page.keyboard.press('Escape')
        # A wrong entry: the sheet names it at once, beside the board.
        page.evaluate('() => { location.hash = "#/play/sudoku-06@1"; }')
        page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "sudoku-06"')
        page.wait_for_timeout(300)
        page.locator('#cell-1').click()
        page.keyboard.press('9')
        page.locator('[data-action="hint"]:visible').first.click()
        page.locator('dialog.hint-walk .hint-told').wait_for()
        seen = page.evaluate(SEEN)
        shoot(page, f'revisit-{width}')
        check('Revisit' in page.locator('dialog[open] .deduction-title').inner_text(), f'{width}x{height}: a wrong entry is named')
        check(seen['focus'] and seen['marks'] and not seen['hidden'] and seen['buttons'], f'{width}x{height}: and marked on the board', seen)
        # A device too slow for this board is told so, and not that nothing can be proved.
        if width == 390:
            page.keyboard.press('Escape')
            page.evaluate('() => { location.hash = "#/play/vault-futoshiki-13@1"; }')
            page.wait_for_function('() => AlibiDiagnostics.getCurrent()?.puzzle.id === "vault-futoshiki-13"')
            page.wait_for_timeout(300)
            if page.locator('dialog[open]').count():
                page.keyboard.press('Escape')
            page.evaluate('''() => { const real = performance.now.bind(performance); let calls = 0;
              performance.now = () => real() + (calls++ ? 3000 : 0); }''')
            page.locator('[data-action="hint"]:visible').first.click()
            page.get_by_role('button', name='Reveal one step', exact=True).wait_for()
            said = page.locator('dialog[open]').inner_text()
            check('takes Hint too long' in said and 'prove nothing' not in said, 'a hint cut short says so', said)
        context.close()
    check(not errors, 'no page errors ' + '; '.join(errors))
    browser.close()
