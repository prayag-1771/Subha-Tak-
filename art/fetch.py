# Downloads the few Poly Haven models and materials the room uses (all CC0) into public/
import json,os,urllib.request,concurrent.futures as cf
H={'User-Agent':'render-script/1.0'}
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=90).read()
def save(u,p):
    os.makedirs(os.path.dirname(p),exist_ok=True)
    if not os.path.exists(p): open(p,'wb').write(get(u))
    return os.path.getsize(p)
models={'painted_wooden_nightstand':'1k','wooden_stool_01':'1k','metal_jug':'1k','vintage_suitcase':'1k'}
tex={'blue_plaster_wall':'2k','floor_tiles_06':'2k','quatrefoil_jacquard_fabric':'2k','rough_linen':'1k','waffle_pique_cotton':'1k','wood_table_worn':'1k'}
jobs=[]
for m,r in models.items():
    f=json.loads(get(f'https://api.polyhaven.com/files/{m}'))['gltf'][r]['gltf']
    jobs.append((f['url'],f'public/m/{m}/{m}.gltf'))
    for p,i in f['include'].items(): jobs.append((i['url'],f'public/m/{m}/{p}'))
for t,r in tex.items():
    f=json.loads(get(f'https://api.polyhaven.com/files/{t}'))
    for k,n in (('Diffuse','d'),('nor_gl','n'),('Rough','r')):
        if k in f: jobs.append((f[k][r]['jpg']['url'],f'public/t/{t}/{n}.jpg'))
        else: print('no',k,t,list(f)[:12])
with cf.ThreadPoolExecutor(12) as ex: s=sum(ex.map(lambda j:save(*j),jobs))
print(len(jobs),'files',round(s/1e6,1),'MB')
