const assert = require('node:assert/strict');
const {planJourney,radius}=require('../app/journey.js');
const mk=require('../app/data/markers.json');
const route=require('../app/data/route.json');
const raw=new Set(route.flatMap(s=>[...s.m,...s.n,...s.sell||[],...s.farm||[]]));
const source=structuredClone(mk.list);
const reference=planJourney(route,mk);
const ids=new Set(), assigned=new Set();
let maximum=0;
for(const s of route){
  assert(!ids.has(s.id),s.id);
  ids.add(s.id);
  assert(s.title&&s.region&&Array.isArray(s.imgs)&&Array.isArray(s.text),s.id);
  for(const k of ['m','n','sell','farm']){
    for(const i of s[k]||[]){
      const [layer,x,y,cat,title]=mk.list[i];
      assert(!assigned.has(i),'Duplicate '+title+' at '+s.id);
      assigned.add(i);
      assert.equal(mk.maps[layer],s.map,s.id+' '+title);
      const distance=8192*Math.hypot(s.x-x,s.y-y);
      maximum=Math.max(maximum,distance);
      assert(distance<=radius,s.id+' '+title+' '+distance);
      if(cat==='NPCs') assert(!['sell','farm'].includes(k));
      if(s.journey===2) assert.equal(k,'m');
    }
  }
}
assert.equal(mk.cats.NPCs.kind,'p');
assert.equal(mk.cats['NPC Invaders'].kind,'g');
for(const i of reference){
  assert(!assigned.has(i));
  assert.notEqual(mk.cats[mk.list[i][3]].kind,'g',mk.list[i][4]);
}
const total=assigned.size+reference.length+mk.hold.length+Object.keys(mk.alias).length;
assert.equal(total,raw.size);
assert.equal(mk.hold.filter(i=>/remembrance/i.test(mk.list[i][5])).length,51);
assert.equal(reference.filter(i=>mk.list[i][3]==='NPCs').length,65);
assert.deepEqual(new Set([...assigned,...reference,...mk.hold,...Object.keys(mk.alias).map(Number)]),raw);
for(const [i,a] of source.entries()){
  if(!raw.has(i)) assert.equal(a[7],'start',a[4]);
}
function checkDrops(i, chain=new Set()){
  assert(!chain.has(i),'Circular drop at '+i);
  assert(mk.list[i]);
  for(const child of mk.drops[i]||[]) checkDrops(child,new Set([...chain,i]));
}
Object.keys(mk.drops).forEach(i=>checkDrops(+i));
const at=id=>route.findIndex(s=>s.id===id);
const get=id=>route[at(id)];
assert.equal(at('rm:w43-39')+1,at('arrival:shadow'));
assert.equal(at('rm:d20-64')+1,at('rm:w43-44'));
assert(get('rm:d1-14').m.includes(4796));
assert(get('rm:d13-50').m.includes(3688));
assert(get('rm:split:4250').m.includes(4732));
assert(get('rm:w45-44').journey!==2);
const second=route.filter(s=>s.journey===2);
assert.equal(second.length,11);
assert.deepEqual(second,route.slice(-11));
assert(route.slice(at('arrival:shadow'),at('rm:w43-44')).every(s=>s.game==='dlc'));
console.log({steps:route.length,assigned:assigned.size,references:reference.length,roundtable:mk.hold.length,aliases:Object.keys(mk.alias).length,initial:source.length-raw.size,maxPixels:maximum.toFixed(2),second:second.length});
