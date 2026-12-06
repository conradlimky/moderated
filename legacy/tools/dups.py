import re,glob,os,collections,sys
root=sys.argv[1]; W=int(sys.argv[2]) if len(sys.argv)>2 else 6
files=[f for f in glob.glob(root+'/src/**/*.ts*',recursive=True)+glob.glob(root+'/shared/*.ts') if '.test.' not in f]
def norm(l):
    l=l.strip()
    l=re.sub(r"'[^']*'|\"[^\"]*\"|`[^`]*`","S",l)
    return l
idx=collections.defaultdict(list)
for f in files:
    lines=open(f).read().splitlines()
    nl=[(i,norm(l)) for i,l in enumerate(lines) if len(norm(l))>3 and not norm(l).startswith(('//','*','/*','import'))]
    for k in range(len(nl)-W+1):
        key='\n'.join(x for _,x in nl[k:k+W])
        if len(key)<160: continue
        idx[key].append((os.path.relpath(f,root),nl[k][0]+1))
seen=set()
for key,locs in sorted(idx.items(),key=lambda x:-len(x[1])):
    if len(locs)<2: continue
    sig=tuple(sorted(set(l[0] for l in locs)))
    k2=tuple((l[0],l[1]//15) for l in locs)
    if k2 in seen: continue
    seen.add(k2)
    print(locs[:4]); print('   ',key.split('\n')[0][:110])
