import { YARD, createDummyDurability, sweepTarget } from './training.js';

export function createTrainingYard(T, scene) {
  const yard = new T.Group(), targets = new T.Group();
  yard.add(targets); yard.visible = false; scene.add(yard);
  const stone = new T.MeshLambertMaterial({color: 0xa69068});
  const mud = new T.MeshLambertMaterial({color: 0x84715a});
  const wood = new T.MeshLambertMaterial({color: 0x594329});
  const straw = new T.MeshLambertMaterial({color: 0x9d8354});
  const blue = new T.MeshLambertMaterial({color: 0x355654});
  const clay = new T.MeshLambertMaterial({color: 0x8a4b33});
  const linen = new T.MeshLambertMaterial({color: 0xc2ab80});
  const mark = new T.MeshLambertMaterial({color: 0x6f5c42});
  const box = new T.BoxGeometry(1,1,1);
  function block(parent, material, x,y,z,w,h,d) {
    const mesh = new T.Mesh(box, material);
    mesh.position.set(x,y,z); mesh.scale.set(w,h,d); parent.add(mesh);
    return mesh;
  }
  const paint = document.createElement('canvas');
  paint.width = paint.height = 256;
  const ink = paint.getContext('2d');
  ink.fillStyle = '#d5bc8f';
  ink.fillRect(0,0,256,256);
  for (let i=0; i<4200; i++) {
    const x=(i*73.61)%256, y=(i*113.37)%256;
    ink.fillStyle=i%3===0 ? '#8f6e4719' : '#f6e4ba29';
    ink.fillRect(x,y,1.3+(i%5)*.36,1);
  }
  ink.strokeStyle='#9f815f45';
  ink.lineWidth=2;
  ink.strokeRect(1,1,254,126);
  ink.strokeRect(1,129,254,126);
  const surface = new T.CanvasTexture(paint);
  surface.encoding=T.sRGBEncoding;
  surface.wrapS=surface.wrapT=T.RepeatWrapping;
  surface.repeat.set(8,7);
  const floorMaterial = new T.MeshLambertMaterial({color:0xcbb086,map:surface});
  const floor = block(yard, floorMaterial, 0, -.035, -4, 25,.08,32);
  floor.receiveShadow = true;
  block(yard,wood,0,.026,0,6,.02,.09);
  for (const side of [-1,1]) {
    block(yard,stone,side*6.9,.12,-9,.33,.24,18);
    block(yard,wood,side*6.88,.248,-9,.12,.03,18);
  }
  for (const side of [-1,1]) {
    block(yard,mud,side*12,1.9,-4,.6,3.8,32);
    block(yard,blue,side*11.67,2.75,-4,.04,.2,31);
    for (let z=-18;z<=9;z+=4.5) {
      block(yard,stone,side*11.6,1.9,z,.9,3.8,1);
      block(yard,wood,side*11.4,3.75,z,1.45,.18,1.25);
    }
  }
  block(yard,mud,0,1.5,-18.84,21,3,.32);
  block(yard,blue,0,2.6,-18.63,21,.21,.13);
  for (const x of [-8,-5,-2,2,5,8]) {
    block(yard,mud,x,1.2,-18.5,1.3,2.4,.5);
    block(yard,stone,x,2.45,-18.5,1.47,.19,.7);
    block(yard,clay,x,1.55,-18.21,.47,.83,.042);
    block(yard,linen,x,1.64,-18.182,.36,.05,.03);
  }
  const checkpoints = [5,10,15];
  const discRadius=.82, discFace=.036;
  checkpoints.forEach(yd => block(yard,mark,0,.008,-yd*YARD,11,.006,.05));
  let drill = '', distance = 5, time = 0, live = [];
  const rayPoint = new T.Vector3();
  const fresh = new T.MeshBasicMaterial({color:0x35635a}), spent = new T.MeshBasicMaterial({color:0x947750});
  function target(x,z, kind, value) {
    const group = new T.Group(); group.position.set(x,0,z); targets.add(group);
    group.userData.center = new T.Vector3(x, .92, z);
    const size = kind === 'range' ? .82 : .64;
    block(group,wood,0,.45,0,.12,.9,.17);
    const durability = kind === 'range' ? null : createDummyDurability();
    const pips = [];
    if (kind === 'range') {
      [[straw,discRadius],[clay,.60],[linen,.38],[blue,.16]].forEach(([mat, r],i) => {
        const disc = new T.Mesh(new T.CircleGeometry(r,28),mat);
        disc.position.set(0,1.14,i*.012); group.add(disc);
      });
      const marker = new T.Mesh(new T.RingGeometry(.90,.97,28),new T.MeshBasicMaterial({color:0xbfa04a}));
      marker.position.y=.022;
      marker.rotation.x=-Math.PI/2;
      marker.visible=value===distance/5;
      group.add(marker);
      group.userData.marker=marker;
      group.userData.center.y = 1.14;
    } else {
      block(group,straw,0,1.04,0,.7,.93,.38);
      block(group,linen,0,1.18,.198,.71,.13,.04);
      block(group,wood,0,1.01,0,1.06,.11,.2);
      block(group,clay,0,1.65,0,.35,.36,.3);
      for (let i = 0; i < durability.remaining; i++) {
        pips.push(block(group,fresh,(i-2)*.13,1.98,.03,.094,.054,.046));
      }
    }
    live.push({ group, x, z, size, kind, value, durability, pips, cooldown: 0, broken: 0 });
  }
  function rangeOffset(target, at) {
    return (.24 + .41*target.value)*Math.sin(at*(target.value+.4));
  }
  return {
    get active() { return !!drill; },
    get drill() { return drill; },
    get rangeRadius() { return discRadius; },
    enter(mode) {
      drill = mode; distance = 5; time = 0; live = []; targets.clear(); yard.visible = true;
      if (mode === 'range') checkpoints.forEach((yardage, i) => target((i-1)*3.3, -yardage*YARD, 'range', i+1));
      else { target(0,-2.0,'post',1); target(-2.2,-4.1,'runner',2); target(2.2,-5,'rush',3); }
    },
    exit() { yard.visible = false; drill = ''; targets.clear(); live = []; },
    chooseDistance(value) {
      if (!checkpoints.includes(value)) return;
      distance = value;
      for (const target of live) {
        if (target.group.userData.marker) target.group.userData.marker.visible = target.value===distance/5;
      }
    },
    get brokenTargets() { return live.filter(t=>t.broken>0).length; },
    aimAt(ray,point) {
      let nearest=Infinity;
      for (const t of live) {
        if (t.kind !== 'range' || Math.abs(ray.direction.z) < 1e-6) continue;
        const distanceAlongRay=(t.z+discFace-ray.origin.z)/ray.direction.z;
        if (distanceAlongRay <= 0 || distanceAlongRay >= nearest) continue;
        ray.at(distanceAlongRay,rayPoint);
        if (rayPoint.distanceToSquared(t.group.userData.center) > discRadius**2) continue;
        nearest=distanceAlongRay;
        point.copy(rayPoint);
      }
      return nearest < Infinity;
    },
    strikeArrow(start,end,hit) {
      let closest=1, target=null;
      for (const t of live) {
        const fraction=(t.z+discFace-start.z)/(end.z-start.z);
        if (t.kind!=='range' || !Number.isFinite(fraction) || fraction<0 || fraction>closest) continue;
        rayPoint.copy(start).lerp(end,fraction);
        if (rayPoint.distanceToSquared(t.group.userData.center) > discRadius**2) continue;
        closest=fraction;
        target=t;
      }
      if (!target) return false;
      end.lerp(start,1-closest);
      hit(end,target.value);
      target.cooldown=.35;
      return true;
    },
    focusPoint(origin) {
      if (drill==='range') return live.find(t=>t.value===distance/5)?.group.userData.center;
      let closest=null, distanceSquared=Infinity;
      for (const target of live) {
        if (target.broken>0) continue;
        const point=target.group.userData.center;
        const d=(point.x-origin.x)**2+(point.z-origin.z)**2;
        if(d<distanceSquared) { closest=point; distanceSquared=d; }
      }
      return closest;
    },
    strike(start,end,radius,hit,technique=false) {
      let target=null, distance=Infinity;
      for (const t of live) {
        if (t.broken>0 || t.cooldown || !sweepTarget(start,end,t.group.userData.center,radius+t.size)) continue;
        const d=t.group.userData.center.distanceToSquared(end);
        if (d<distance) { target=t; distance=d; }
      }
      if (!target) return 0;
      target.cooldown=.26;
      if (technique && target.durability?.hit()) {
        const remaining=target.durability.remaining;
        target.pips[remaining].material=spent;
        if (remaining===0) target.broken=3.2;
        hit(target.group.userData.center,target.value,remaining);
      } else hit(target.group.userData.center,target.value);
      return 1;
    },
    update(dt) {
      time += dt;
      live.forEach(t => {
        t.cooldown = Math.max(0,t.cooldown-dt);
        const g=t.group;
        if (t.broken>0) {
          t.broken=Math.max(0,t.broken-dt);
          const fall=Math.min(1,(3.2-t.broken)/.36);
          g.rotation.x=-fall*fall*1.48;
          g.visible=fall<.94;
          if (t.broken>0) return;
          t.durability.reset();
          t.pips.forEach(pip=>{ pip.material=fresh; });
          g.rotation.x=0;
          g.visible=true;
        }
        g.position.x = t.x + (t.kind === 'runner' ? 1.7*Math.sin(time*1.65) : t.kind === 'range' ? rangeOffset(t,time) : 0);
        g.position.z = t.z + (t.kind === 'rush' ? 1.55*Math.sin(time*1.7) : 0);
        g.userData.center.x=g.position.x; g.userData.center.z=g.position.z;
        g.rotation.z = Math.sin(t.cooldown*14)*t.cooldown*.15;
      });
    },
  };
}
