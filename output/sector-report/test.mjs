import test from 'node:test';
import assert from 'node:assert/strict';
import {windows, DAY, SPAN, median, direction, goodBlockCount, compare, summary, analyze} from './analysis.mjs';
const good=km=>({valid:24,reach:Array.from({length:72},(_,slice)=>({slice,band:-1,positions:20,p995Km:km}))});
test('six 4-hour pairs have matching UTC hours and exclude the change',()=>{
  for(const days of [2,7]) for(const at of [1798564260,1798567200]){
    const [before,after]=windows(at,days);
    assert.ok(before.at(-1)+SPAN<=at && after[0]>at && after[0]<=at+3600);
    assert.equal(after.at(-1)+SPAN-after[0],DAY);
    before.forEach((t,i)=>assert.equal(after[i]-t,days*DAY));
  }
  assert.throws(()=>windows(1798564260,1));
});
test('compass wrap and median',()=>{
  for(let d=0;d<8;d++)assert.equal(good(100).reach.filter(r=>direction(r.slice)===d).length,9);
  assert.equal(direction(67),0);assert.equal(direction(4),1);
  assert.equal(median([]),null);assert.equal(median([4,2,8,7]),5.5);
});
test('blocks need matching boundaries, recorded polls and at least 95% success',()=>{
  const blocks=Array.from({length:24},(_,i)=>({start:i*600,end:i*600+600,pollsOk:95,pollsFailed:5}));
  assert.equal(goodBlockCount(blocks,0),24);
  blocks[3].pollsOk=93;blocks[8].pollsOk=null;blocks[9].end=0;blocks.pop();
  assert.equal(goodBlockCount(blocks,0),20);
});
test('missing windows, sparse overlap and altitude filtering never give a zero change',()=>{
  const a=good(110),b=good(170);
  assert.equal(compare(a,b,0,1).why,'sample');
  assert.equal(compare(a,b,-1,1).diff,60);
  b.valid=23;assert.equal(compare(a,b,-1,1).why,'gaps');b.valid=24;
  a.reach.slice(4,7).forEach(r=>r.positions=19);
  b.reach.slice(7,9).forEach(r=>r.positions=19);
  assert.equal(compare(a,b,-1,1).n,4);
  assert.equal(compare(a,b,-1,1).why,'sample');
});
test('a change must recur and have no large opposing difference',()=>{
  const status=xs=>summary(xs.map(diff=>({diff}))).status;
  assert.equal(status([20,20,20,20,1,0]),'up');
  assert.equal(status([20,20,20,20,1,-20]),'mixed');
  assert.equal(status([-20,-22,-23,-25]),'down');
  assert.equal(status([35,null,undefined,37,40]),'few');
  const result=analyze(Array(6).fill(good(200)),Array(6).fill(good(230)));
  assert.equal(result[0][3].delta,30);assert.equal(result[1][3].delta,null);
});
