"""Tone-map Sentinel-2 L2A reflectance for arid sites where the default TCI clips highlights.
Run after atlas-imagery.py. Give the root data folder as the only argument.
"""
from pathlib import Path
import urllib.request as req, urllib.parse, json, math, sys, hashlib, shutil, tempfile
from PIL import Image
import rasterio, numpy as np
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
from concurrent.futures import ThreadPoolExecutor
def run(p,j):
    parent=p.parent
    a=json.loads(p.read_text());bounds=a['bounds']
    if len(sys.argv)>2:
        items=json.loads(Path(sys.argv[2]+str(j)+'.json').read_text())
    else:
        x,y=math.floor((bounds[0]+bounds[2])/2),math.floor((bounds[1]+bounds[3])/2)
        time=a['date']
        q=dict(collections="sentinel-2-l2a",bbox=f'{x},{y},{x+1},{y+1}',datetime=time+"T00:00:00Z/"+time+"T23:59:59Z",limit=100)
        url="https://earth-search.aws.element84.com/v1/search?"+urllib.parse.urlencode(q)
        items=json.load(req.urlopen(url,timeout=45))['features']
    item=next(i for i in items if i['assets']['visual']['href']==a['source'])
    def load(channel):
        src=item['assets'][channel]
        url=src['href'];u=urllib.parse.urlsplit(url)
        assert u.scheme=="https" and u.hostname=="sentinel-cogs.s3.us-west-2.amazonaws.com"
        with tempfile.TemporaryDirectory() as tmp:
            file=Path(tmp)/"band.tif"
            with req.urlopen(url,timeout=135) as r,file.open("wb") as out:shutil.copyfileobj(r,out,length=1024**2)
            with rasterio.open(file) as ds:
                dst=np.zeros((2400,2400),dtype=np.uint16)
                reproject(rasterio.band(ds,1),dst,dst_transform=from_bounds(*bounds,2400,2400),dst_crs="EPSG:4326",resampling=Resampling.bilinear)
                if np.any(dst==0):
                    raise ValueError("Band has missing pixels. Retained the validated visual composite.")
            meta=src['raster:bands'][0]
            reflectance=dst.astype(np.float32)*meta['scale']+meta.get('offset',0)
            print('site',j,channel,np.percentile(reflectance,[25,95,99]),flush=True)
            return reflectance,dict(source=url,sha256=hashlib.file_digest(file.open('rb'),'sha256').hexdigest())
    with ThreadPoolExecutor(2) as pool:rgb=list(pool.map(load,["red","green","blue"]))
    values=np.stack([v[0] for v in rgb],axis=2)
    high=np.percentile(values,99.94)
    output=np.uint8(np.clip(np.power(np.maximum(0,values-.006)/high,.69)*254,0,255))
    img=Image.fromarray(output)
    for name,im in [('ortho',img),('overview',img.resize((720,720),Image.Resampling.LANCZOS))]:
        file=parent/(name+'.jpeg')
        im.save(file.with_suffix('.tmp'),'JPEG',quality=94,subsampling=0)
        file.with_suffix('.tmp').replace(file)
    a['bands']=[v[1] for v in rgb];a['stretch']=float(high)
    p.with_suffix('.tmp').write_text(json.dumps(a))
    p.with_suffix('.tmp').replace(p)
    print("complete",j,flush=True)
for j,p in enumerate(sorted(Path(sys.argv[1]).rglob('imagery.json'))):
    try:run(p,j)
    except ValueError as e:print(j,str(e))
