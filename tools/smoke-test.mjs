// Run the inline engine with a minimal DOM. No browser dependencies.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url),'utf8');
const source = html.split('<script>')[1].split('</script>')[0];
const noop = () => {};
const element = () => ({
  children: [], append(child) { this.children.push(child); },
  classList: {toggle:noop,add:noop,remove:noop},
  setAttribute:noop, addEventListener:noop, getContext:noop
});
const elements = new Map([...html.matchAll(/id="(.*?)"/g)].map(m=>[m[1],element()]));
const document = {getElementById:id=>elements.get(id),createElement:element,querySelectorAll:()=>[]};
let seed = 17;
const math = Object.create(Math);
math.random = () => (seed = seed*16807 % 2147483647)/2147483647;

function verify() {
  assert.equal(new Set(LEVELS.map(rows=>rows.join(''))).size,12);
  startGame();
  for (let n=1;n<=12;n++) {
    assert.equal(level,n);
    assert.equal(map[12][6],BASE);
    const cells = new Set([12*13+4]);
    for (const cell of cells) {
      const x=cell%13, y=Math.floor(cell/13);
      for (let d=0;d<4;d++) {
        const c=x+DX[d], r=y+DY[d];
        if ([EMPTY,TREE].includes(map[r]?.[c])) cells.add(r*13+c);
      }
    }
    for (const c of SPAWNS) assert(cells.has(c),'spawn unreachable in '+n);
    update(.03);
    assert(player && !collidesAt(player,player.x,player.y));
    // Enemies cover both preferred spawn points, including a partial overlap.
    tanks = [137,322].map(x=>new Tank(x,456,DOWN,'#ff4343',74,false));
    player = null;
    spawnPlayer();
    assert(player && !collidesAt(player,player.x,player.y));
    press('KeyW');
    togglePause();
    assert(paused && !keys.KeyW);
    togglePause();
    assert(!paused);
    for (const owner of ['player','enemy']) {
      updateBullet(new Bullet(260,482,DOWN,190,1,owner),.01);
      assert.equal(baseAlive,owner==='player');
    }
    assert.equal(state,'gameover');
    startGame();
    assert.equal(level,n);
    press('Space');
    for (let frame=0;frame<600 && state==='playing';frame++) update(1/60);
    keys.Space=false;
    assert(enemiesSpawned>0);
    startGame();
    update(.03);
    let bosses=0;
    while (spawnQueue.length) {
      spawnEnemy();
      const t=tanks.at(-1);
      assert(!t.isPlayer && t.alive);
      if (t.boss) { bosses++; assert(t.hp>=6); }
      t.spawnTimer=0;
      for (let i=0;i<12 && t.alive;i++) damageTank(t);
      assert(!t.alive);
    }
    assert.equal(bosses,n%4===0 ? 1 : 0);
    assert.equal(state,'stageclear');
    assert(wins[n]>=1000);
    nextLevel();
  }
  assert.equal(state,'title');
  console.log('PASS: 12 maps, routes, spawning, defense, retries, combat simulation, bosses and progression');
}
// Read-only steering. Only key events affect gameplay, including retries.
function pilot(){
 function tick(){ update(1/60); }
 const arrows=['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'];
 function choose(p){
  if(!p)return -1;
  const x=p.x+18,y=p.y+18;
  const danger=(x,y)=>{
   if(p.shield>.15)return 0;
   return bullets.some(b=>{
    if(b.owner!=='enemy')return false;
    const dx=x-b.x,dy=y-b.y,along=dx*DX[b.dir]+dy*DY[b.dir];
    return along>-12&&along<85&&Math.abs(dx*DY[b.dir]-dy*DX[b.dir])<21;
   });
  };
  // Patrol above the core, dodge incoming rounds and line up a clear shot.
  let best=-1,high=-1e9;
  for(let d=-1;d<4;d++){
   const dir=d<0?p.dir:d;
   let xx=x,yy=y;
   if(d>=0&&!collidesAt(p,x-18+DX[d]*6,y-18+DY[d]*6)){
    xx+=DX[d]*6; yy+=DY[d]*6;
   }
   let value=-Math.abs(yy-420)*1.4-Math.abs(xx-260)*.12;
   if(danger(xx,yy))value-=500;
   if(danger(xx+DX[dir]*16,yy+DY[dir]*16)&&d>=0)value-=180;
   let target=-1e5;
   for(const t of tanks){
    if(t.isPlayer||!t.alive)continue;
    const dx=t.x+18-xx,dy=t.y+18-yy;
    const along=dx*DX[dir]+dy*DY[dir],off=Math.abs(dx*DY[dir]-dy*DX[dir]);
    let v=t.y*.33-Math.abs(dx)*.84;
    if(along>0&&off<18){
     let clear=true;
     for(let j=20;j<along-16;j+=12){
      const tile=tileAt(xx+DX[dir]*j,yy+DY[dir]*j);
      if(tile===STEEL||tile===BASE)clear=false;
     }
     if(clear)v+=120-off*1.5+(p.bulletCooldown<=.04?55:0);
    }
    target=Math.max(target,v);
   }
   value+=target;
   if(d<0)value+=.1;
   if(value>high){high=value;best=d;}
  }
  return best;
 }
 let held=-1;
 function input(d){
  if(d===held)return;
  if(held>=0)key(arrows[held],false);
  if(d>=0)key(arrows[d],true);
  held=d;
 }
 function enter(){key('Enter',true);key('Enter',false)}
 enter();
 let retries=0,frames=0;
 const results=[];
 while(level<=12){
  if(state!=='playing')throw Error(state);
  key('Space',true);
  let f=0;
  while(state==='playing'&&f<10800){

   if(f%2===0)input(choose(player));
   tick();
   f++;frames++;
  }
  input(-1);key('Space',false);

  if(state==='stageclear'){
   results.push([level,retries,f,lives,enemiesKilled,score]);
   if(level===12)break;
   retries=0;
  }else if(state==='gameover'&&retries<15)retries++;
  else throw Error('stuck '+level);
  enter();
 }
 assert.equal(results.length,12);
 assert.equal(enemiesKilled,totalEnemies);
 assert(baseAlive && lives>0);
 console.log('PASS: 12 stages cleared via input in',frames,'frames, retries:',results.map(r=>r[1]).join(', '));
}

const events = {};
function key(code,down) {
  events[down ? 'keydown' : 'keyup']({code,preventDefault:noop,target:{}});
}
for (const test of [verify,pilot]) {
  seed = 17;
  const marker = 'requestAnimationFrame(loop);\n})();';
  assert(source.includes(marker), 'Missing engine entry point');
  const engine = source.replace(marker,'('+test.toString()+')();\n})();');
  runInNewContext(engine, {
    setTimeout:noop, assert, console, Math:math, document, key,
    window:{addEventListener:(name,handler)=>events[name]=handler},
    performance, requestAnimationFrame:noop
  }, {timeout:30000});
}
