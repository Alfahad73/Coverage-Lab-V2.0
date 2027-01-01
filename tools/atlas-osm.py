"""Extract local vector layers from a Geofabrik OSM PBF. Geometry and distances remain local."""
from pathlib import Path
from math import sin,cos,radians,hypot,atan2,degrees
import sys,json,osmium,shapely, re, collections, gzip,hashlib,datetime
base=Path(sys.argv[1]);source=Path(sys.argv[2])
sites=[]
for p in sorted(base.rglob('field-site.json')):
    a=json.loads(p.read_text());x,y=a['origin']['lon'],a['origin']['lat']
    sites.append((p.parent,x,y,cos(radians(y)),[],[]))
if not sites:raise ValueError("missing site data")
def height(v):
    if not v:return None
    m=re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(m|ft|')?\s*",v)
    if not m: return None
    h=float(m.group(1))*(0.3048 if m.group(2) in ["ft","'"] else 1)
    return round(h,1) if 0.5<=h<=1200 else None
def classify(t):
    if t.get('building','no') not in ['no','ruins','construction']:return 'building'
    if t.get('man_made') in ['tower','mast','water_tower','communications_tower','chimney','crane','silo','lighthouse','flare'] or t.get('power') in ['tower','pole']:return "tower"
    if t.get('aeroway'):return 'airport'
    if t.get('harbour') or t.get('industrial')=='port' or t.get('man_made') in ['pier','breakwater','quay'] or t.get('landuse')=='port':return 'port'
    if t.get('landuse') in ['industrial','quarry','construction'] or t.get('power') in ['substation','plant']:return 'industry'
    if t.get('natural') in ['water','coastline','beach','wetland','sand'] or t.get('waterway'):return 'water'
    if t.get('leisure') in ['garden','park','golf_course','pitch'] or t.get('landuse') in ['grass','farmland','orchard','forest','recreation_ground']:return 'park'
    if 'highway' in t and t.get('highway') not in ['steps','crossing','traffic_signals']:return 'road'
    if t.get("place") in ['city','town','village','suburb','quarter','neighbourhood','industrial']:return 'place'
def feature(t,xy,ident):
    kind=classify(t)
    if not kind or len(xy)<1:return
    for folder,x,y,c,fs,stats in sites:
        if len(xy)==1:
            a,b=xy[0]
            if abs(b-y)>.109 or abs(a-x)*c>.109:continue
            g='Point'
        else:
            if not any(abs(b-y)<.109 and abs(a-x)*c<.109 for a,b in xy):continue
            if xy[0]==xy[-1] and len(xy)>=4 and kind not in ['road'] and t.get('area')!='no':
                g='Polygon'
                shape=shapely.Polygon(xy)
                if shape.is_empty:continue
                p=shape.representative_point()
                a,b=p.x,p.y
            else:
                if kind=='building':continue
                g='LineString'
                a,b=min(xy,key=lambda q:((q[0]-x)*c)**2+(q[1]-y)**2)
        dx,dy=(a-x)*c*111195,(b-y)*111195
        d=round(hypot(dx,dy))
        if d>12000 and kind in ['building','tower','place']: continue
        props={'kind':kind,'role':next((t[k] for k in ['building','man_made','highway','aeroway','place','landuse','power','natural','waterway'] if k in t),kind)}
        for name,key in [('name','name'),('name:ar','ar'),('name:en','en')]:
            if name in t and (kind!='building' or t.get('building') not in ['house','residential']):props[key]=t.get(name)[:96]
        if kind in ['building','tower']:
            h=height(t.get('height'))
            lv=height(t.get('building:levels'))
            if lv and lv>160:lv=None
            flag='tag' if h else 'levels' if lv else 'unknown'
            props.update(m=h or (lv*3 if lv else (12 if kind=='tower' else 3)),quality=flag,d=d,az=round(degrees(atan2(dx,dy))%360,2),x=round(a,7),y=round(b,7))
            if lv:props['levels']=lv
            stats.append((d,kind,flag,g))
        xy2=[[round(a,7),round(b,7)] for a,b in xy]
        fs.append(dict(type='Feature',properties=props,geometry=dict(type=g,coordinates=xy2[0] if g=='Point' else [xy2] if g=='Polygon' else xy2)))
tags=['building','aeroway','man_made','highway','harbour','industrial','power','landuse','natural','waterway','leisure','place']
for obj in osmium.FileProcessor(str(source),osmium.osm.NODE|osmium.osm.WAY).with_locations("flex_mem").with_filter(osmium.filter.KeyFilter(*tags)):
    if obj.is_node():
        if not ('place' in obj.tags or 'man_made' in obj.tags or 'power' in obj.tags):continue
        if obj.location.valid():feature(obj.tags,[(obj.location.lon,obj.location.lat)],obj.id)
    elif obj.is_way() and len(obj.nodes)>1:
        n=obj.nodes[0]
        if not n.location.valid():continue
        if not any(abs(n.lat-y)<.5 and abs(n.lon-x)*c<.5 for _,x,y,c,_,_ in sites):continue
        if all(q.location.valid() for q in obj.nodes):
            feature(obj.tags,[(q.lon,q.lat) for q in obj.nodes],obj.id)
sha=hashlib.file_digest(source.open("rb"),'sha256').hexdigest()
for j,(folder,x,y,c,fs,stats) in enumerate(sites):
    print("site",j,'layers',collections.Counter(f['properties']['kind'] for f in fs),flush=True)
    counts={}
    for r in [500,1000,5000,10000]:
        sub=collections.Counter(k+'-'+flag for d,k,flag,g in stats if d<=r)
        counts[r]=dict(sub)
        print(r,counts[r],flush=True)
    meta=dict(source='OpenStreetMap contributors / Geofabrik GCC',sha256=sha,generated=str(datetime.date.today()),license="ODbL 1.0",counts=counts)
    for part,subset in [('context',[f for f in fs if f['properties']['kind'] not in ['building','tower']]),('near',[f for f in fs if f['properties']['kind'] in ['building','tower'] and f['properties']['d']<=1200]),('far',[f for f in fs if f['properties']['kind'] in ['building','tower'] and f['properties']['d']>1200])]:
        with gzip.open(folder/(part+'.geojson.gz'),'wt',encoding='utf8',compresslevel=5) as o:
            json.dump(dict(type="FeatureCollection",features=subset),o,separators=(',',':'),ensure_ascii=False)
    (folder/'vectors.json').write_text(json.dumps(meta))
