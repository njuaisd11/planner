import sys, datetime as dt, json
from playwright.sync_api import sync_playwright
U='http://localhost:8787/'; errs=[]; ok=0
def check(n,c):
    global ok
    print(('PASS ' if c else 'FAIL ')+n); ok+=bool(c)
    if not c: errs.append(n)
T=dt.date.today(); iso=lambda n:(T+dt.timedelta(n)).isoformat()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def dev(w,h,**k):
        c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=2,has_touch=True,timezone_id='America/Sao_Paulo',accept_downloads=True,**k);g=c.new_page();g.set_default_timeout(6000)
        g.on('pageerror',lambda e:errs.append('JS '+str(e)));g.on('console',lambda m:errs.append('console '+m.text) if m.type=='error' and 'ERR_INTERNET' not in m.text and '400' not in m.text and 'WebSocket' not in m.text else None)
        g.goto(U);return c,g
    cp,ph=dev(402,874,is_mobile=True); ci,ip=dev(820,1180)
    synced=lambda g:g.wait_for_timeout(1300)
    def resync(g): g.evaluate("window.dispatchEvent(new Event('online'))"); g.wait_for_timeout(700)
    shot=lambda g,n:(g.wait_for_timeout(350),g.screenshot(path=f'/tmp/s-{n}.png'))
    shot(ph,'login')
    ph.get_by_role('button',name='Create account').click()
    ph.get_by_label('Email').fill('l@x.com');ph.get_by_label('Password').fill('segredo123');ph.locator('form .primary').click()
    ph.get_by_role('heading',name='Habits').wait_for();synced(ph)
    ip.get_by_label('Email').fill('l@x.com');ip.get_by_label('Password').fill('errada');ip.locator('form .primary').click()
    check('wrong password refused',ip.get_by_role('alert').inner_text().startswith('That email'))
    ip.get_by_label('Password').fill('segredo123');ip.locator('form .primary').click()
    ip.get_by_role('heading',name='Habits').wait_for();synced(ip)
    check('6 habits and 5 goals, no doubles',ip.locator('.habits-today .row').count()==6 and ip.locator('.goal-line').count()==5)
    add=lambda g,n:((g.locator('.tabs .add') if g is ph else g.locator('.rail-add')).click(),g.locator('.quick button',has_text=n).first.click())
    # task phone -> ipad
    add(ph,'Task');ph.get_by_label('Title').fill('Entregar redação');ph.get_by_label('Priority').select_option('1');ph.get_by_label('Add a subtask',exact=True).fill('Revisar');ph.locator('.sheet .li.add button').click();ph.locator('.sheet .primary').click();synced(ph);resync(ip)
    check('task made on iPhone shows on iPad',ip.get_by_text('Entregar redação').count()>0)
    ip.get_by_role('checkbox',name='Complete Entregar redação').click();synced(ip);resync(ph)
    check('completed on iPad, still visible on iPhone',ph.locator('.row.done',has_text='Entregar redação').count()==1)
    # overdue
    add(ph,'Task');ph.get_by_label('Title').fill('Lista de física');ph.get_by_label('Due date').fill(iso(-1));ph.locator('.sheet .primary').click()
    check('overdue task on Home',ph.locator('#s-tasks .late',has_text='Overdue').count()>=1)
    # top 3
    ph.locator('.top.blank').first.click();ph.get_by_label('New priority').fill('Treinar discurso');ph.locator('.sheet .li.add button').click();ph.locator('.pick',has_text='Lista de física').click();ph.locator('.sheet .primary').click()
    check('top 3 picks',ph.locator('.top:not(.blank)').count()==2)
    # study -> reviews
    add(ph,'Exam');ph.get_by_label('Subject').fill('Matemática');ph.get_by_label('Date').fill(iso(12))
    for t in('Função exponencial','Logaritmo'): ph.get_by_label('Add a topic').fill(t);ph.locator('.sheet .li.add button').click()
    ph.locator('.sheet .primary').click()
    add(ph,'Study record');ph.get_by_label('Subject').fill('Matemática');ph.get_by_label('Date').fill(iso(-1));ph.get_by_label('Topic').first.fill('Gráfico da exponencial');ph.get_by_label('Minutes studied').fill('50');ph.get_by_label('For the exam').select_option(index=1);ph.get_by_label('Exam topic').select_option('Função exponencial');ph.locator('.sheet .primary').click()
    check('review appears on Home',ph.locator('#s-reviews',has_text='Gráfico da exponencial').count()==1)
    ph.goto(U+'#tasks');check('review appears in Tasks',ph.get_by_text('Gráfico da exponencial').count()==1);shot(ph,'tasks')
    ph.get_by_text('Gráfico da exponencial').click();ph.locator('.rate button',has_text='Easy').click();check('rating schedules next review','Next review' in ph.locator('.toast').inner_text())
    ph.goto(U+'#study');check('exam knows studied topics',ph.get_by_text('1 of 2 topics studied').count()==1);shot(ph,'study')
    # timetable
    ph.goto(U+'#calendar');mon=T+dt.timedelta(7-T.weekday())
    ph.get_by_role('button',name='Add a class').click()
    for n,s,e,ds in(('Matemática','07:30','08:20',('Monday','Wednesday')),('História','08:20','09:10',('Monday','Friday')),('Física','09:30','10:20',('Tuesday','Thursday'))):
        ph.get_by_label('Class',exact=True).fill(n);ph.get_by_label('Starts',exact=True).fill(s);ph.get_by_label('Ends').fill(e)
        for d in('Monday','Tuesday','Wednesday','Thursday','Friday'):
            q=ph.locator('.sheet').get_by_role('button',name=d)
            if (q.get_attribute('aria-pressed')=='true')!=(d in ds): q.click()
        ph.get_by_label('Starts on').fill(iso(0));ph.get_by_role('button',name='Save and add another').click()
    ph.get_by_role('button',name='Close').click()
    ph.get_by_role('button',name='Week',exact=True).click();ph.get_by_role('button',name='Next',exact=True).click()
    check('classes repeat next week',ph.locator('.week .row:has(time)',has_text='Matemática').count()==2);shot(ph,'week')
    ph.locator('.week .row:has(time)',has_text='Matemática').first.click();ph.get_by_role('button',name='Edit',exact=True).click();ph.get_by_role('button',name='Only').click();ph.get_by_label('Starts',exact=True).fill('10:40');ph.get_by_label('Ends').fill('11:30');ph.locator('.sheet .primary').click();ph.wait_for_timeout(200)
    check('one class edited alone',ph.locator('.week time',has_text='10:40').count()==1 and ph.locator('.week .row:has(time)',has_text='Matemática').count()==2)
    ph.get_by_role('button',name='Next',exact=True).click();check('other weeks unchanged',ph.locator('.week time',has_text='07:30').count()==2)
    ph.locator('.week .row:has(time)',has_text='História').first.click();ph.get_by_role('button',name='Delete',exact=True).click();ph.get_by_role('button',name='This day and').click();ph.wait_for_timeout(200)
    check('series ends from that day',ph.locator('.week .row:has(time)',has_text='História').count()==0)
    ph.locator('.toast button').click();ph.wait_for_timeout(200);check('undo brings it back',ph.locator('.week .row:has(time)',has_text='História').count()==2)
    # holiday
    add(ph,'Event');ph.get_by_label('Title').fill('Feriado');ph.get_by_label('All day').check();ph.get_by_label('Date',exact=True).fill((mon+dt.timedelta(7)).isoformat());ph.get_by_label('Category').select_option('Holiday');ph.get_by_label('No classes').check();ph.locator('.sheet .primary').click();ph.wait_for_timeout(200)
    check('holiday hides that day\'s classes',ph.locator('.week .row:has(time)',has_text='Matemática').count()==1)
    add(ph,'Event');ph.get_by_label('Title').fill('Treino de debate');ph.get_by_label('Starts').fill('16:00');ph.get_by_label('Ends').fill('17:30');ph.get_by_label('Category').select_option('Debate');ph.locator('.sheet .primary').click()
    ph.get_by_role('button',name='Today',exact=True).click();ph.get_by_role('button',name='Day',exact=True).click();check('hourly day view',ph.locator('.block',has_text='Treino de debate').count()==1);check('90 minute block has its height',80<ph.locator('.block',has_text='Treino de debate').bounding_box()['height']<86);shot(ph,'day')
    ph.get_by_role('button',name='Month',exact=True).click();shot(ph,'month')
    # habits
    ph.goto(U+'#habits');ph.get_by_role('checkbox',name='Exercise').last.click();ph.get_by_role('button',name='Exercise').first.click();shot(ph,'habits')
    check('weekly habit counts',ph.get_by_text('1 of 4').count()==1);synced(ph)
    # offline
    cp.set_offline(True);ph.goto(U+'#home');ph.reload();ph.get_by_role('heading',name='Habits').wait_for()
    check('opens with no internet',ph.locator('.goal-line').count()==5)
    add(ph,'Task');ph.get_by_label('Title').fill('Feita offline');ph.locator('.sheet .primary').click();ph.wait_for_timeout(900)
    check('offline notice',ph.locator('.banner').count()==1);shot(ph,'offline')
    ph.reload();ph.get_by_role('heading',name='Habits').wait_for();check('offline task survives reload',ph.get_by_text('Feita offline').count()>0)
    cp.set_offline(False);resync(ph);synced(ph);resync(ip);check('offline task reaches iPad',ip.get_by_text('Feita offline').count()>0)
    # goals, search, export
    ip.goto(U+'#goals');ip.locator('.goal').first.click();ip.get_by_label('Add a milestone').fill('Treino semanal');ip.locator('.sheet .li.add button').click();ip.get_by_label('Work out progress').check();ip.get_by_role('checkbox',name='Treino semanal').click();ip.locator('.sheet .primary').click();ip.wait_for_timeout(200)
    check('goal progress from milestones',ip.locator('.goal',has_text='100%').count()==1);shot(ip,'goals')
    ip.get_by_role('button',name='Vision board',exact=True).click();ip.locator('input[type=file]').set_input_files('/tmp/i.png');ip.locator('.board img').wait_for()
    ip.get_by_role('button',name='Add quote').click();ip.get_by_label('Quote').fill('Estudar é abrir portas');ip.locator('.sheet .primary').click();synced(ip);shot(ip,'vision')
    ip.get_by_role('button',name='Search').click();ip.get_by_label('Search everything').fill('fisica');check('search ignores accents and crosses sections',ip.locator('.hits').count()>=2);shot(ip,'search')
    ip.keyboard.press('Escape');ip.goto(U+'#options')
    with ip.expect_download() as d: ip.get_by_role('button',name='Download backup').click()
    n=len(json.load(open(d.value.path()))['records']);check(f'backup file has data ({n})',n>20)
    ip.goto(U+'#calendar');shot(ip,'cal');ip.goto(U+'#home');shot(ip,'home');ph.reload();ph.wait_for_timeout(1200);ph.evaluate('scrollTo(0,0)');shot(ph,'home')
    for r in('home','calendar','tasks','study','habits','goals','options'):
        for g in(ph,ip):
            g.goto(U+'#'+r);g.wait_for_timeout(120);w=g.evaluate('document.documentElement.scrollWidth-innerWidth')
            if w>0: check(f'{r} fits width',False)
    # second account sees nothing
    co,ot=dev(402,874);ot.get_by_role('button',name='Create account').click();ot.get_by_label('Email').fill('o@x.com');ot.get_by_label('Password').fill('segredo123');ot.locator('form .primary').click();ot.get_by_role('heading',name='Habits').wait_for();synced(ot)
    check('another account cannot see her data',ot.get_by_text('Feita offline').count()==0)
    ph.goto(U+'#options');ph.get_by_role('button',name='Sign out').click();ph.get_by_role('heading',name='Welcome back').wait_for();check('sign out clears the device',ph.evaluate("indexedDB.databases().then(d=>d.length)")==0)
    b.close()
print(ok,'passed');print('\n'.join(errs) or 'no errors');sys.exit(bool(errs))
