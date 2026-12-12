// Original carbon-ink marks. The canvas is built once and sprites are recycled.
export function createInkImpact(THREE, scene, fullWash) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  let seed = 1753;
  function grain() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  ctx.translate(64, 64);
  const wash = ctx.createRadialGradient(0, 0, 5, 0, 0, 56);
  wash.addColorStop(0, 'rgba(255,255,255,1)');
  wash.addColorStop(0.62, 'rgba(255,255,255,.92)');
  wash.addColorStop(1, 'rgba(255,255,255,.25)');
  ctx.fillStyle = wash;
  ctx.beginPath();
  for (let i = 0; i < 64; i++) {
    const angle = i / 64 * Math.PI * 2;
    const r = 29 + grain() * 14 + 11 * Math.cos(angle * 5) ** 4;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r * 0.78;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 49; i++) {
    const angle = grain() * Math.PI * 2;
    const r = 29 + grain() * 32;
    const width = 0.7 + grain() ** 2 * 3.4;
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.beginPath();
    ctx.ellipse(Math.cos(angle) * r, Math.sin(angle) * r * 0.8,
      width * 1.6, width * 0.56, angle, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  let cursor = 0;
  const pool = Array.from({ length: fullWash ? 96 : 56 }, () => {
    const material = new THREE.SpriteMaterial({
      map, color: 0x141414, transparent: true, depthWrite: false, toneMapped: false
    });
    const sprite = new THREE.Sprite(material);
    sprite.renderOrder = 6;
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, age: 0, ttl: 0, size: 0, vx: 0, vy: 0, vz: 0, fleck: false };
  });

  function burst(x, y, z, dx, dz, heavy = false) {
    const angle = Math.atan2(dz, dx);
    const count = heavy ? (fullWash ? 18 : 12) : (fullWash ? 12 : 8);
    for (let i = 0; i < count; i++) {
      const p = pool[cursor];
      cursor = (cursor + 1) % pool.length;
      p.fleck = i >= 2;
      const spread = angle + (Math.random() - 0.5) * 2.6;
      const speed = p.fleck ? (1.2 + Math.random() * 4.5) : 0.65;
      p.age = 0;
      p.ttl = p.fleck ? 0.31 + Math.random() * 0.28 : 0.33 + i * 0.08;
      p.size = p.fleck ? 0.09 + Math.random() ** 2 * 0.32 : (heavy ? 1.46 : 1.1) * (i === 0 ? 1 : 0.69);
      p.vx = Math.cos(spread) * speed;
      p.vz = Math.sin(spread) * speed;
      p.vy = p.fleck ? 0.7 + Math.random() * 2.7 : 0.26;
      p.sprite.position.set(x + p.vx * 0.032, y + i * 0.018, z + p.vz * 0.032);
      p.sprite.material.rotation = Math.random() * Math.PI;
      p.sprite.material.opacity = 0.95;
      p.sprite.scale.set(p.size, p.size * 0.7, 1);
      p.sprite.visible = true;
    }
  }

  function update(dt) {
    for (const p of pool) {
      if (!p.sprite.visible) continue;
      p.age += dt;
      const phase = p.age / p.ttl;
      if (phase >= 1) {
        p.sprite.visible = false;
        continue;
      }
      const drag = Math.exp(-dt * (p.fleck ? 3 : 8));
      p.vx *= drag;
      p.vz *= drag;
      p.vy -= dt * (p.fleck ? 11 : 1.6);
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.position.y = Math.max(0.07, p.sprite.position.y + p.vy * dt);
      const size = p.size * (p.fleck ? 1 - 0.5 * phase : 0.8 + 0.5 * Math.min(1, phase * 5));
      p.sprite.scale.set(size * (p.fleck ? 1.35 : 1), size * 0.74, 1);
      p.sprite.material.opacity = 0.95 * (1 - Math.max(0, phase - 0.36) / 0.64) ** 1.25;
    }
  }

  return {
    burst,
    update,
    clear() { for (const p of pool) p.sprite.visible = false; },
    get active() { return pool.filter(p => p.sprite.visible).length; }
  };
}

// A dry-brush wake keyed to the strike frame. UVs run from the heel to the tip of the stroke.
export function createBrushSweep(THREE, scene, fullWash) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createLinearGradient(0, 0, 256, 0);
  fade.addColorStop(0, 'rgba(255,255,255,0)');
  fade.addColorStop(0.18, 'rgba(255,255,255,.75)');
  fade.addColorStop(0.57, 'rgba(255,255,255,1)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  for (let i = 0; i < 36; i++) {
    const edge = Math.abs(i - 17.5) / 17.5;
    const start = (i * 29 % 37) + edge * 47;
    const end = 253 - (i * 41 % 33) - edge * 58;
    ctx.fillRect(start, i + 13, end - start, i % 4 === 0 ? 1 : 2);
  }

  const geometry = new THREE.BufferGeometry();
  const segments = 24;
  const positions = new Float32Array((segments + 1) * 6);
  const uvs = new Float32Array((segments + 1) * 4);
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    uvs.set([u, 0, u, 1], i * 4);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const material = new THREE.MeshBasicMaterial({
    color: 0x181c17, map: new THREE.CanvasTexture(canvas), transparent: true,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  scene.add(mesh);
  let age = 0;
  let lifespan = 0.25;

  function strike(origin, yaw, range, arc, step) {
    const heavy = step === 3;
    const direction = step === 1 ? -1 : 1;
    const width = (heavy ? 0.56 : 0.37) * (fullWash ? 1.18 : 1);
    const span = arc + (fullWash ? 0.2 : 0.07);
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const angle = (u * 2 - 1) * span * direction;
      const radius = range * (0.67 + Math.sin(u * Math.PI) * 0.16);
      const thickness = width * (0.14 + Math.sin(u * Math.PI) * 0.86);
      const height = 1.03 + (u - 0.5) * (step === 2 ? -1.28 : 0.58) + (heavy ? 0.12 : 0);
      const x = Math.sin(angle), z = Math.cos(angle);
      positions.set([x * radius, height + thickness * 0.34, z * radius,
        x * (radius - thickness), height - thickness * 0.35, z * (radius - thickness)], i * 6);
    }
    geometry.attributes.position.needsUpdate = true;
    mesh.position.copy(origin);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(1);
    material.opacity = fullWash ? 0.94 : 0.70;
    age = 0;
    lifespan = heavy ? 0.37 : 0.26;
    mesh.visible = true;
  }

  return {
    strike,
    update(dt) {
      if (!mesh.visible) return;
      age += dt;
      const t = Math.min(1, age / lifespan);
      material.opacity = (fullWash ? 0.94 : 0.70) * (1 - t ** 1.8);
      mesh.scale.set(1 + t * 0.12, 1, 1 + t * 0.12);
      if (t >= 1) mesh.visible = false;
    },
    clear() { mesh.visible = false; },
    get active() { return mesh.visible; },
  };
}
