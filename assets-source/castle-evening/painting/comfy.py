import json,os,sys,time,urllib.request,urllib.parse,pathlib,random
U='http://127.0.0.1:8188'; OUT=pathlib.Path('G:/castle-art/raw')
S=pathlib.Path(os.environ['STUDIO_WORKFLOWS'])  # local-asset-studio workflows/api
def post(p,d): 
    r=urllib.request.Request(U+p,json.dumps(d).encode(),{'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=60))
def upload(path):
    b='xxBOUNDxx'; p=pathlib.Path(path); body=(f'--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}\r\nContent-Disposition: form-data; name="image"; filename="castle_{p.name}"\r\nContent-Type: image/png\r\n\r\n').encode()+p.read_bytes()+f'\r\n--{b}--\r\n'.encode()
    r=urllib.request.Request(U+'/upload/image',body,{'Content-Type':f'multipart/form-data; boundary={b}'}); return json.load(urllib.request.urlopen(r,timeout=60))['name']
def run(g,name):
    t=time.time(); g['10' if g.get('10',{}).get('class_type')=='SaveImage' else next(k for k in g if g[k]['class_type']=='SaveImage')]['inputs']['filename_prefix']='castle/'+name
    pid=post('/prompt',{'prompt':g})['prompt_id']
    while True:
        time.sleep(1.5)
        try: h=json.load(urllib.request.urlopen(U+'/history/'+pid,timeout=60))
        except Exception as e: print('wait',e); continue
        if pid in h: break
    h=h[pid]
    if h['status']['status_str']!='success': print(name,'FAILED',json.dumps(h['status'])[-1500:]); return None
    outs=[]
    for n in h['outputs'].values():
        for im in n.get('images',[]):
            q=urllib.parse.urlencode({k:im[k] for k in('filename','subfolder','type')})
            d=urllib.request.urlopen(U+'/view?'+q,timeout=60).read(); o=OUT/f'{name}.png'; o.write_bytes(d); outs.append(str(o))
    print(name,round(time.time()-t),'s',flush=True); return outs[0]
def zimg(name,prompt,w,h,seed,steps=8,init=None,denoise=1.0):
    g=json.loads((S/'zimage-fast-api.json').read_text()); g['2']['inputs']['device']='default'; g['4']['inputs']['text']=prompt; g['7']['inputs'].update(width=w,height=h); g['8']['inputs'].update(seed=seed,steps=steps,denoise=denoise)
    if init:
        g['20']={'class_type':'LoadImage','inputs':{'image':upload(init)}}; g['22']={'class_type':'ImageScale','inputs':{'image':['20',0],'upscale_method':'lanczos','width':w,'height':h,'crop':'disabled'}}
        g['21']={'class_type':'VAEEncode','inputs':{'pixels':['22',0],'vae':['3',0]}}; g['8']['inputs']['latent_image']=['21',0]
    return run(g,name)
def klein(name,prompt,imgs,w,h,seed,steps=6,mp=1.5):
    g=json.loads((S/'restyle-klein-api.json').read_text()); g['4']['inputs']['text']=prompt; g['7']['inputs']['noise_seed']=seed; g['9']['inputs'].update(steps=steps,width=w,height=h); g['10']['inputs'].update(width=w,height=h)
    for k in('14','15','16','17','18'): g.pop(k)
    p,n=['4',0],['5',0]
    for i,im in enumerate(imgs):
        a=f'{100+i*10}'; g[a]={'class_type':'LoadImage','inputs':{'image':upload(im)}}
        g[a+'s']={'class_type':'ImageScaleToTotalPixels','inputs':{'image':[a,0],'upscale_method':'lanczos','megapixels':mp,'resolution_steps':16}}
        g[a+'e']={'class_type':'VAEEncode','inputs':{'pixels':[a+'s',0],'vae':['3',0]}}
        g[a+'p']={'class_type':'ReferenceLatent','inputs':{'conditioning':p,'latent':[a+'e',0]}}; g[a+'n']={'class_type':'ReferenceLatent','inputs':{'conditioning':n,'latent':[a+'e',0]}}
        p,n=[a+'p',0],[a+'n',0]
    g['6']['inputs'].update(positive=p,negative=n); return run(g,name)
def free(): post('/free',{'unload_models':True,'free_memory':True})
def kleinl(name,prompt,imgs,w,h,seed,lora=None,steps=6,mp=None,strength=1.0):
    mp=mp or w*h/1048576
    global json
    g_run=run
    def patched(g,n):
        if lora:
            g['900']={'class_type':'LoraLoaderModelOnly','inputs':{'model':['1',0],'lora_name':lora,'strength_model':strength}}; g['6']['inputs']['model']=['900',0]
        return g_run(g,n)
    globals()['run']=patched
    try: return klein(name,prompt,imgs,w,h,seed,steps,mp)
    finally: globals()['run']=g_run
