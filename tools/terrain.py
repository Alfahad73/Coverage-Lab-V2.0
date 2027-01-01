"""Build a private offline Copernicus package from whole 1° tiles. Supply a local field-site.json."""
from pathlib import Path
from math import floor
from concurrent.futures import ThreadPoolExecutor
import sys, json, datetime, tempfile, hashlib, urllib.request, time
import rasterio
import numpy as np
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin

def url(lat,lon,res):
    label=("N" if lat>=0 else "S")+f"{abs(lat):02d}_00_"+("E" if lon>=0 else "W")+f"{abs(lon):03d}_00"
    key=f"Copernicus_DSM_COG_{res//3:02d}_{label}_DEM"
    return f"https://copernicus-dem-{res}m.s3.amazonaws.com/{key}/{key}.tif"
def tile(params):
    lat,lon,res=params
    name=url(lat,lon,res)
    file=cache/(hashlib.sha256(name.encode()).hexdigest()+".tif")
    for i in range(3):
        try:
            if not file.exists():
                with urllib.request.urlopen(name,timeout=50) as response: data=response.read(96*1024*1024)
                with rasterio.MemoryFile(data) as f:
                    with f.open() as ds: assert ds.crs.to_epsg()==4326
                file.write_bytes(data)
            with rasterio.open(file) as ds:
                assert ds.crs.to_epsg()==4326 and abs(ds.bounds.left-lon)<0.01 and abs(ds.bounds.bottom-lat)<0.01
                ds.read(1,window=((0,2),(0,2)))
            return name,file
        except Exception as e:
            if getattr(e,'code',None) in [403,404]: break
            time.sleep(i+1)
    return name,None
def prepare(path):
    folder=path.parent
    site=json.loads(path.read_text())
    x=site['origin']['lon'];y=site['origin']['lat']
    meta={"date":datetime.date.today().isoformat(),"source":"Copernicus DEM via AWS","vertical":"EGM2008","crs":"EPSG:4326","grids":[],"files":[]}
    arrays=[]
    for res,span in [(90,1.25),(30,0.18)]:
        scale=36000//res*3 # 1200 or 3600
        n=int(scale*span)*2+1
        left=(round(x*scale)-n//2)/scale; top=(round(y*scale)+n//2)/scale
        todo=[(i,j,res) for i in range(floor(top-2*span),floor(top)+1) for j in range(floor(left),floor(left+2*span)+1)]
        print("grid",res,len(todo),flush=True)
        output=np.full((n,n),-32768,dtype=np.int16)
        tf=from_origin(left-0.5/scale,top+0.5/scale,1/scale,1/scale)
        with ThreadPoolExecutor(3) as pool:
            for name,file in pool.map(tile,todo):
                if file is None:
                    print("tile unavailable; kept as missing",flush=True)
                    continue
                with rasterio.open(file) as src:
                    reproject(rasterio.band(src,1),output,dst_crs=src.crs,dst_transform=tf,dst_nodata=-32768,init_dest_nodata=False,resampling=Resampling.nearest)
                meta['files'].append({"key":name,"sha256":hashlib.sha256(file.read_bytes()).hexdigest()})
        ok=output!=-32768
        print(res,"valid",round(ok.mean()*100,1),"site",output[n//2,n//2],"max",np.max(output),flush=True)
        if ok.any():
            meta['grids'].append(dict(left=left,top=top,n=n,scale=scale,res=res,offset=sum(a.size for a in arrays)))
            arrays.append(output)
    if not arrays or not any(a[a.shape[0]//2,a.shape[0]//2]!=-32768 for a in arrays):raise ValueError("no site coverage")
    with (folder/"terrain.bin.tmp").open("wb") as f:
        for a in arrays:f.write(a.astype("<i2").tobytes())
    (folder/"terrain.bin.tmp").replace(folder/"terrain.bin")
    (folder/"terrain.json").write_text(json.dumps(meta))
if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:
        cache=Path(tmp)
        for p in sys.argv[1:]:prepare(Path(p))
