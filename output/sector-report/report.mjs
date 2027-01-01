import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {analyze,DAY,SPAN,windows,goodBlockCount,THRESHOLD} from './analysis.mjs';

const port = Number(process.env.LAB_PORT || 8505);
const date = t=>new Date(t*1000).toISOString().slice(0,16).replace('T',' ');
const safe = str=>String(str).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,130);
const load = (name, encoding='utf8')=>readFile(new URL(name, import.meta.url),encoding);
async function get(path, params={}) {
  const url=new URL('/api/'+path,'http://127.0.0.1:'+port);
  url.search=new URLSearchParams(params);
  const result=await fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!result.ok) throw Error('HTTP '+result.status+' /api/'+path);
  return result.json();
}

async function capture(day, params) {
  const {blocks}=await get('history/series',{...params,from:day[0],to:day[0]+DAY});
  if(!Array.isArray(blocks)) throw Error('تنسيق السجل غير مدعوم');
  const results=[];
  for(const from of day) {
    const valid=goodBlockCount(blocks,from);
    if(valid!==24){ results.push({valid,reach:[]});continue }
    const w=await get('history/window',{...params,from,to:from+SPAN});
    if(!Array.isArray(w.reach) || w.from!==from || w.to!==from+SPAN) throw Error('صيغة النافذة غير متوافقة');
    results.push({valid:Math.min(valid, Number(w.blocksWithData)||0),reach:w.reach});
  }
  return results;
}

async function main() {
  const [sid,mid,offset='2']=process.argv.slice(2);
  if(sid==='--help') {
    console.log('node report.mjs\nnode report.mjs list\nnode report.mjs STATION_ID\nnode report.mjs STATION_ID MARKER_ID [2|7]\nLAB_PORT=8505 (localhost)');
    return;
  }
  if(!Number.isInteger(port) || port<1 || port>65535) throw Error('قيمة LAB_PORT غير صالحة');
  const info=await get('stations');
  const stations=info.stations.filter(s=>s.feeds.some(f=>f.type==='adsb'));
  if(!stations.length) throw Error('أضف محطة ADS-B أولاً أو انتظر اكتمال إعداد المحطات التجريبية.');
  if(info.saving?.stopped) console.warn('تنبيه: التسجيل متوقف بسبب المساحة المتاحة.');
  console.log('المحطات المتاحة');
  stations.forEach((s,i)=>console.log((i+1)+'. '+safe(s.name)+'   '+safe(s.id)+(s.demo?'   [تجريبية]':'')));
  if(sid==='list')return;
  const ui=sid?null:createInterface({input:stdin,output:stdout});
  try{
    const s=sid?stations.find(x=>x.id===sid):stations[Number(await ui.question('رقم المحطة في القائمة؟ '))-1];
    if(!s)throw Error('تعذر تحديد المحطة');
    const params={station:s.id,feed:'adsb'};
    const markers=await get('markers',params);
    if(!markers.length) throw Error('لا توجد علامات لهذه المحطة. أضف في Markers علامة بوقت التعديل الحقيقي.');
    console.log('العلامات بتوقيت UTC');
    markers.forEach(m=>console.log('#'+m.id+'   '+date(m.time)+'   '+safe(m.label)));
    if(sid && !mid)return;
    const id=Number(mid||await ui.question('رقم العلامة بعد # ؟ '));
    const m=markers.find(m=>m.id===id);
    if(!m)throw Error('رقم العلامة غير صحيح');
    const days=Number(ui?(await ui.question('الفاصل بين بدايتي المقارنة بالأيام (2 أو 7، الافتراضي 2)؟ ')).trim()||2:offset);
    const [before,after]=windows(m.time,days);
    const range=await get('history/range',params);
    if(!range.last || range.last<after[0]+DAY) throw Error('لم يكتمل سجل ما بعد التعديل حتى '+date(after[0]+DAY)+' UTC. تحقق من استمرار التسجيل.');
    if(!range.first || range.first>=before[0]+DAY) throw Error('لا توجد بيانات تفصيلية للفترة السابقة المختارة. راجع مدة الاحتفاظ أو الفاصل الزمني.');
    const other=markers.filter(k=>k.id!==m.id && k.time>=before[0] && k.time<after[0]+DAY).length;
    console.log('تجري قراءة الفترات المتناظرة من السجل المحلي…');
    const data=analyze(await capture(before,params),await capture(after,params));
    const report={demo:!!s.demo,at:m.time,days,before:before[0],after:after[0],other,data,threshold:THRESHOLD};
    const json=JSON.stringify(report).replaceAll('<','\\u003c');
    const html=(await load('template.html')).replace('__ARABIC_FONT__', await load('arabic.woff2','base64'))
        .replace('__OFL__',()=>loadLicense).replace('__REPORT_DATA__',()=>json);
    const path=resolve('sectors-'+new Date().toISOString().replace(/\D/g,'').slice(0,17)+'.html');
    await writeFile(path,html,{flag:'wx'});
    console.log('تم إنشاء التقرير المحلي\n'+path);
  }finally{ui?.close()}
}
const loadLicense=await load('FONT-LICENSE.txt');
main().catch(e=>{
  console.error(e.message==='fetch failed'?'تعذر الاتصال ببرنامج Coverage Lab على 127.0.0.1:'+port+'. شغّله على هذا الجهاز وتحقق من المنفذ.':e.message);
  process.exitCode=1;
});
