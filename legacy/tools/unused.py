import re,glob,os,sys
root=sys.argv[1]
files=[f for f in glob.glob(root+'/src/**/*.ts*',recursive=True)+glob.glob(root+'/shared/*.ts')]
src={f:open(f).read() for f in files}
prod={f:s for f,s in src.items() if '.test.' not in f}
# files never imported
def mod(f): return os.path.splitext(os.path.basename(f))[0]
print('== files not imported by app code')
for f in prod:
    m=mod(f)
    if m in ('main','vite-env'): continue
    pat=re.compile(r"from ['\"][^'\"]*/"+re.escape(m)+r"['\"]")
    if not any(pat.search(s) for g,s in prod.items() if g!=f): print('  ',os.path.relpath(f,root), '(tests only)' if any(pat.search(s) for g,s in src.items() if g!=f) else '')
print('== exports unused outside their file (app code)')
for f,s in prod.items():
    for m in re.finditer(r'^export (?:const|function|interface|type|class|enum) (\w+)',s,re.M):
        n=m.group(1)
        word=re.compile(r'\b'+n+r'\b')
        inside=len(word.findall(s))
        other=sum(len(word.findall(t)) for g,t in prod.items() if g!=f)
        tests=sum(len(word.findall(t)) for g,t in src.items() if g!=f and '.test.' in g)
        if other==0: print(f'   {os.path.relpath(f,root)}: {n}  (used in own file {inside-1}x, tests {tests}x)')
