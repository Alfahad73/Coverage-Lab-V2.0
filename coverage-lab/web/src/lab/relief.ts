export type Dem={lat:number;lon:number;side:number;data:DataView};
export function hgt(name:string,buffer:ArrayBuffer):Dem{
 const m=/^([NS])(\d{2})([EW])(\d{3})(?:\.[\w-]+)*\.hgt$/i.exec(name);
 const side=Math.sqrt(buffer.byteLength/2);
 if(!m||![1201,3601].includes(side))throw Error("hgt");
 return {lat:(m[1]!.toUpperCase()==="S"?-1:1)*Number(m[2]),lon:(m[3]!.toUpperCase()==="W"?-1:1)*Number(m[4]),side,data:new DataView(buffer)}
}
export function elevation(tiles:Dem[],lat:number,lon:number){
 const d=tiles.find(x=>lat>=x.lat&&lat<=x.lat+1&&lon>=x.lon&&lon<=x.lon+1);
 if(!d)return null;
 const i=Math.round((d.lat+1-lat)*(d.side-1)),j=Math.round((lon-d.lon)*(d.side-1));
 const z=d.data.getInt16(2*(i*d.side+j),false);
 return z===-32768?null:z
}
const R=6371.0088, k=4/3, deg=Math.PI/180;
export function horizon(m:number){return Math.sqrt(2*R*k*Math.max(0,m)/1000)}
export function profileDEM(tiles:Dem[],lat:number,lon:number,az:number,km:number){
 const a=lat*deg,b=az*deg;
 return Array.from({length:301},(_,i)=>{
   const d=i*km/300/R,lat2=Math.asin(Math.sin(a)*Math.cos(d)+Math.cos(a)*Math.sin(d)*Math.cos(b));
   const lon2=lon+Math.atan2(Math.sin(b)*Math.sin(d)*Math.cos(a),Math.cos(d)-Math.sin(a)*Math.sin(lat2))/deg;
   const z=elevation(tiles,lat2/deg,lon2);
   return {d:d*R,z,bulge:1000*d*R*(km-d*R)/(2*k*R)}
 })
}
export function sight(p:ReturnType<typeof profileDEM>,h:number,ft:number){
 const ground=p[0]!.z;if(ground===null)return null;
 const target=ft*.3048,max=p.at(-1)!.d;
 const line=p.map(v=>ground+h+(target-ground-h)*v.d/max);
 const hit=p.findIndex((v,i)=>v.z!==null&&i>0&&v.z+v.bulge>=line[i]!);
 return {line,hit:hit>=0?p[hit]!.d:null,complete:p.every(v=>v.z!==null)}
}
