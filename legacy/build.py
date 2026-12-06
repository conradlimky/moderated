"""Assemble the Moderated site: shell + Home data + the two apps (base64) into one HTML file."""
import json, glob, re, base64, sys
ROOT='/home/claude/site'
pl=f'{ROOT}/planner'
majors=[{k:json.load(open(f))[k] for k in ('id','label')} for f in sorted(glob.glob(f'{pl}/shared/data/degrees/*.json'))]
pairs_official=[json.load(open(f))['degrees'] for f in sorted(glob.glob(f'{pl}/shared/data/double-degrees/*.json'))]
official=json.load(open(f'{pl}/shared/data/rules/double-degree-programmes.json'))['programmes']
dd=[{'id':p['id'],'label':p['label'],'primaryIds':p['sides'][0]} for p in official]
def progs(folder):
    # what Home needs to offer a programme the way the planner does: excluded degrees (x), notes for its start term
    out=[]
    for f in glob.glob(f'{pl}/shared/data/{folder}/*.json'):
        d=json.load(open(f))
        out.append({'id':d['id'],'label':d['label'],**({'x':d['excludedDegrees']} if d.get('excludedDegrees') else {}),**({'notes':d['notes']} if d.get('notes') else {})})
    return sorted(out,key=lambda x:x['label'].lower())
rules=json.load(open(f'{pl}/shared/data/rules/university.json'))
legacy=json.load(open(f'{pl}/shared/data/rules/legacy-ids.json'))
colleges=sorted([json.load(open(f)) for f in glob.glob(f'{pl}/shared/data/colleges/*.json')],key=lambda c:c['label'].lower())
# Home's degree list: every degree the planner has (name, degree, school from its file) and the few it doesn't
degrees=sorted([{'l':g['label'],'d':g['degree'],'s':g['school'],'p':g['id']} for g in (json.load(open(f)) for f in glob.glob(f'{pl}/shared/data/degrees/*.json'))]
  +[{'l':d['label'],'d':d['degree'],'s':d['school']} for d in json.load(open(f'{pl}/shared/data/rules/home-only-degrees.json'))['degrees']],key=lambda d:d['l'].lower())
# second-degree suggestions: every pair inside an official double degree programme, by Home label
label_of={m['id']:m['label'] for m in majors}
pairs={}
for p in official:
    for a in p['sides'][0]:
        for b in p['sides'][1]:
            if a==b: continue
            for x,y in ((a,b),(b,a)):
                if x in label_of and y in label_of: pairs.setdefault(label_of[x],{}).setdefault(label_of[y],p['id'])
ddPairs={k:[[d2,i] for d2,i in v.items()] for k,v in pairs.items()}
college_label={c['id']:c['label'] for c in colleges}
data={'degrees':degrees,'ddPairs':ddPairs,'majors':majors,'doubleDegrees':dd,'secondMajors':progs('second-majors'),'minors':progs('minors'),
      'colleges':[c['label'] for c in colleges],'maxMinors':rules['maxMinors'],
      # ids older saved profiles may hold (the planner reads the same files)
      'legacy':{'majors':legacy['majors'],'college':college_label[legacy['college']],
                'doubleDegrees':{p['id']:p['degrees'][1] for p in (json.load(open(f)) for f in glob.glob(f'{pl}/shared/data/double-degrees/*.json'))}}}
shim='<script>'+open(f'{ROOT}/shim.js').read()+'</script>'
# Home and the Grade Predictor share their helpers and lettering styles
common='<style>'+open(f'{ROOT}/common.css').read()+'</style><script>'+open(f'{ROOT}/common.js').read()+'</script>'
def with_shim(path):
    html=open(path).read()
    i=html.lower().index('<head>')+len('<head>')
    return html[:i]+'\n'+shim+html[i:]          # storage fallback must run before any app script
b64=lambda html: base64.b64encode(html.encode()).decode()
apps={'grades':b64(with_shim('/home/claude/moderated.html').replace('<script>',common+'<script>',1)),'planner':b64(with_shim(f'{pl}/dist/index.html'))}
shell=open(f'{ROOT}/shell.html').read().replace('<!--__SHIM__-->',shim+common)
assert '/*__DATA__*/null' in shell and '/*__APPS__*/null' in shell
out=shell.replace('/*__DATA__*/null',json.dumps(data,ensure_ascii=False)).replace('/*__APPS__*/null',json.dumps(apps))
dest=sys.argv[1] if len(sys.argv)>1 else f'{ROOT}/moderated-nus.html'
open(dest,'w').write(out)
print(dest, f'{len(out)/1e6:.2f} MB', {k:(len(v) if hasattr(v,'__len__') else v) for k,v in data.items()})
