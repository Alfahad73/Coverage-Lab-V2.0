/** Independent read-only analysis for Coverage Lab 1.0. All times are UTC seconds. */
export const BANDS = [-1, 0, 1, 2];
export const DAY = 86400;
export const SPAN = DAY / 6;
export const THRESHOLD = 20;
export const direction = slice => Math.floor(((slice + 5) % 72) / 9);
export const median = values => {
  const v = values.slice().sort((a, b) => a - b);
  return v.length ? (v[Math.floor((v.length-1)/2)] + v[Math.floor(v.length/2)]) / 2 : null;
};

export function windows(at, days) {
  if (!Number.isSafeInteger(at) || at <= 0 || ![2, 7].includes(days)) throw Error('Invalid date or interval');
  const after = (Math.floor(at/3600)+1)*3600;
  return [after-days*DAY, after].map(start => Array.from({length:6}, (_,i)=> start+i*SPAN));
}

export function goodBlockCount(blocks, start) {
  const index = new Map(blocks.map(b => [b.start, b]));
  let ok = 0;
  for(let t=start; t<start+SPAN; t+=600) {
    const b = index.get(t);
    if(b && b.end === t+600 && Number.isFinite(b.pollsOk) && b.pollsOk>0 &&
       Number.isFinite(b.pollsFailed) && b.pollsFailed>=0 && b.pollsOk/(b.pollsOk+b.pollsFailed)>=0.95) ok++;
  }
  return ok;
}

function eligible(window, band, dir) {
  const data = new Map();
  for(const r of window.reach) {
    if(r.band!==band || !Number.isInteger(r.slice) || r.slice<0 || r.slice>71 ||
       direction(r.slice)!==dir || !Number.isFinite(r.positions) || r.positions<20 ||
       !Number.isFinite(r.p995Km) || r.p995Km<0) continue;
    data.set(r.slice, r.p995Km);
  }
  return data;
}

export function compare(a, b, band, dir) {
  if(a.valid!==24 || b.valid!==24) return {why:'gaps',valid:[a.valid,b.valid]};
  const x=eligible(a, band, dir), y=eligible(b, band, dir);
  const common=[...x.keys()].filter(s=>y.has(s));
  if(common.length<5) return {why:'sample',n:common.length};
  const before=median(common.map(s=>x.get(s)));
  const after=median(common.map(s=>y.get(s)));
  return {before, after, diff:after-before, n:common.length};
}

export function summary(pairs) {
  const diffs=pairs.map(p=>p.diff).filter(Number.isFinite);
  const plus=diffs.filter(d=>d>=THRESHOLD).length;
  const minus=diffs.filter(d=>d<=-THRESHOLD).length;
  const status=diffs.length<4 ? 'few' : plus>=4 && !minus ? 'up' : minus>=4 && !plus ? 'down' : 'mixed';
  return {pairs, plus, minus, count:diffs.length, delta:median(diffs), status};
}

export function analyze(before, after) {
  if(before.length!==6 || after.length!==6) throw Error('Six periods are needed on each side');
  return BANDS.map(band=>Array.from({length:8},(_,dir)=>
    summary(before.map((a,i)=>compare(a,after[i],band,dir)))));
}
