# Every shot and light the site uses. Each line is one path-traced picture per light; run.mjs drives a headless
# browser through render.html and writes the raw linear result to out/. Expect about two hours on an integrated GPU.
one(){ echo "== $1"; node run.mjs "render.html?$1" 7200 2>&1 | grep --line-buffered -E "done|depth|FAIL|LOST|DONE|EXC"; }
W="w=1920&h=1200&spp=80&ft=110"; C="w=1600&h=900&spp=72&ft=110"
one "$W&tag=wide&depth=1&lights=heater,moon,dawn,tube,alarm"
one "$W&tag=wide-open&people=0&win=open&depth=1&lights=dawn"
one "$W&tag=wide-crack&win=crack&lights=moon"
one "$C&tag=floor&shot=floor&depth=1&lights=heater,moon,alarm,dawn"
one "$C&tag=floor-open&shot=floor&people=0&win=open&depth=1&lights=dawn"
one "$C&tag=box&shot=box&depth=1&lights=lcd,alarm,tube"
one "$C&tag=box-safe&shot=box&screen=SUBAH%20TAK|SAFE&lights=lcd"
one "$C&tag=box-danger&shot=box&screen=UTHIYE!%20KHATRA|KHIDKI%20KHOLIYE&lights=lcd"
one "$C&tag=window-open&shot=window&people=0&win=open&lights=dawn"
one "$C&tag=razai&shot=razai&people=0&win=open&lights=dawn"
one "$W&tag=coal&kind=angithi&depth=1&lights=heater,moon,dawn,tube,alarm"
one "$W&tag=coal-crack&kind=angithi&win=crack&lights=moon"
one "$W&tag=coal-open&kind=angithi&people=0&win=open&depth=1&lights=dawn"
echo ALLDONE
