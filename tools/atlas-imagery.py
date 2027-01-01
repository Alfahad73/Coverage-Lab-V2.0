"""Download whole licensed Sentinel-2 RGB scenes. Crop and project privately on disk."""
from pathlib import Path
import urllib.request as req, urllib.parse, json, math, sys, hashlib, shutil, tempfile
from PIL import Image
import rasterio, numpy as np
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
def prepare(path, reuse=None):
    a=json.loads(path.read_text()); y=a['origin']['lat']; x=a['origin']['lon']
    folder=path.parent
    left, bottom=math.floor(x), math.floor(y)
    # search with a whole-degree cell, never a receiver coordinate
    if reuse is None:
        q=dict(collections="sentinel-2-l2a",bbox=f'{left},{bottom},{left+1},{bottom+1}',limit=100)
        url="https://earth-search.aws.element84.com/v1/search?"+urllib.parse.urlencode(q)
        items=json.load(req.urlopen(url,timeout=50))['features']
    else: items=json.loads(reuse.read_text())
    size=2400
    dx=0.108/math.cos(math.radians(y))
    bounds=[x-dx,y-.108,x+dx,y+.108]
    for i in sorted(items,key=lambda i:i["properties"].get("eo:cloud_cover",100)):
        west,south,east,north=i['bbox']
        if west>=bounds[0] or south>=bounds[1] or east<=bounds[2] or north<=bounds[3]:continue
        href=i.get("assets",{}).get("visual",{}).get("href","")
        u=urllib.parse.urlsplit(href)
        if u.scheme!="https" or u.hostname!="sentinel-cogs.s3.us-west-2.amazonaws.com":continue
        with tempfile.TemporaryDirectory() as tmp:
            file=Path(tmp)/"rgb.tif"
            try:
                with req.urlopen(href,timeout=100) as r,file.open("wb") as out:
                    shutil.copyfileobj(r,out,length=1024**2)
                with rasterio.open(file) as ds:
                    assert ds.count>=3 and abs(ds.res[0]-10)<0.1
                    output=np.zeros((3,size,size),dtype=np.uint8)
                    reproject(rasterio.band(ds,[1,2,3]),output,dst_transform=from_bounds(*bounds,size,size),dst_crs="EPSG:4326",resampling=Resampling.bilinear)
                valid=(output.max(axis=0)>0).mean()
                if valid<.999:continue
                print('valid',round(valid,4),i['properties']['datetime'][:10],round(output.mean(),1),flush=True)
                img=Image.fromarray(output.transpose(1,2,0))
                img.save(folder/'ortho.jpeg','JPEG',quality=92,subsampling=0)
                img.resize((720,720),Image.Resampling.LANCZOS).save(folder/'overview.jpeg','JPEG',quality=89)
                meta=dict(date=i['properties']['datetime'][:10],bounds=bounds,cloud=i['properties']['eo:cloud_cover'],source=href,sha256=hashlib.file_digest(file.open('rb'),'sha256').hexdigest(),resolution=10,license='Contains modified Copernicus Sentinel data '+i['properties']['datetime'][:4])
                (folder/'imagery.json').write_text(json.dumps(meta))
                return
            except Exception as e:
                print('failed scene',type(e).__name__,getattr(e,'code',''),flush=True)
                if e.__class__.__name__ not in ('HTTPError','TimeoutError','URLError'):raise
    raise ValueError('No suitable image in this batch')
if __name__=="__main__":
    for j,p in enumerate(sorted(Path(sys.argv[1]).rglob("field-site.json"))):
        print("site",j,flush=True)
        prepare(p, Path(sys.argv[2]+str(j)+'.json') if len(sys.argv)>2 else None)
