// The southern pylon and river bank are built from original geometry.
export function buildRiverGate(THREE, scene, radius) {
  const gate = new THREE.Group();
  gate.position.z = -(radius + 9);
  const stone = new THREE.MeshLambertMaterial({ color: 0xa9a18a });
  const cap = new THREE.MeshLambertMaterial({ color: 0x595a4d });
  const shadow = new THREE.MeshLambertMaterial({ color: 0x303a35 });
  const copper = new THREE.MeshLambertMaterial({ color: 0x72827a });
  const bronze = new THREE.MeshLambertMaterial({ color: 0xc4a174 });
  const ochre = new THREE.MeshLambertMaterial({ color: 0x875341 });
  const box = new THREE.BoxGeometry(1, 1, 1);

  function block(material, x, y, z, w, h, d) {
    const piece = new THREE.Mesh(box, material);
    piece.position.set(x, y, z);
    piece.scale.set(w, h, d);
    gate.add(piece);
    return piece;
  }

  const pylon = new THREE.CylinderGeometry(0.72, 1, 1, 4, 1);
  pylon.rotateY(Math.PI * 0.25);
  for (const side of [-1, 1]) {
    const x = side * 6.8;
    const pier = new THREE.Mesh(pylon, stone);
    pier.position.set(x, 4.25, 0);
    pier.scale.set(6, 8.5, 3.7);
    gate.add(pier);
    block(cap, x, 0.47, 0, 8.7, 0.94, 5.4);
    block(stone, x, 8.34, 0, 6.5, 0.4, 4.35);
    block(cap, x, 8.59, 0, 6.9, 0.22, 4.6);
    block(copper, x, 8.81, 0, 6.25, 0.34, 4.15);
    block(stone, x, 9.07, 0, 6.85, 0.22, 4.58);

    for (let i = 0; i < 10; i++) {
      const y = 1.16 + i * 0.66;
      block(cap, x, y, (1 - y / 8.5 * 0.28) * 2.65, 8.06 - y * 0.31, 0.035, 0.048);
    }

    const reliefY = 4.4;
    const reliefZ = 2.33;
    block(shadow, x, reliefY, reliefZ - 0.06, 2.55, 2.7, 0.18);
    block(copper, x, reliefY, reliefZ + 0.04, 2.25, 2.4, 0.08);
    for (const offset of [-0.76, 0, 0.76]) {
      block(bronze, x + offset, reliefY - 0.24, reliefZ + 0.1, 0.09, 1.2, 0.04);
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.54, 4), bronze);
      petal.position.set(x + offset, reliefY + 0.58, reliefZ + 0.11);
      petal.rotation.z = Math.PI;
      petal.scale.z = 0.24;
      gate.add(petal);
    }
    block(ochre, x, reliefY - 1.37, reliefZ - 0.01, 2.65, 0.17, 0.22);
  }

  block(shadow, 0, 3.9, -1.8, 5.6, 7.8, 0.45);
  block(stone, 0, 6.78, 0, 7, 0.85, 4.6);
  block(cap, 0, 7.3, 0, 7.7, 0.35, 5.05);
  block(copper, 0, 7.61, 0, 6.9, 0.26, 4.58);
  const medallion = new THREE.Mesh(new THREE.CircleGeometry(0.51, 24), bronze);
  medallion.position.set(0, 6.81, 2.34);
  gate.add(medallion);
  for (const side of [-1, 1]) {
    const feather = block(bronze, side * 1.19, 6.68, 2.38, 1.42, 0.085, 0.07);
    feather.rotation.z = side * 0.14;
    block(bronze, side * 1.06, 6.53, 2.38, 1.05, 0.05, 0.055).rotation.z = side * 0.1;
  }

  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(135, 21),
    new THREE.MeshLambertMaterial({ color: 0x505e59 })
  );
  river.rotation.x = -Math.PI * 0.5;
  river.position.set(0, 0.06, -17.2);
  gate.add(river);
  const ripple = new THREE.MeshLambertMaterial({ color: 0x7e8c81 });
  const ripples = new THREE.InstancedMesh(box, ripple, 70);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < ripples.count; i++) {
    dummy.position.set(Math.sin(i * 25.13) * 62, 0.075, -8.5 - (i * 3.73) % 18.5);
    dummy.scale.set(1.6 + (i * 7.1) % 7.7, 0.01, 0.03 + (i % 4) * 0.019);
    dummy.updateMatrix();
    ripples.setMatrixAt(i, dummy.matrix);
  }
  gate.add(ripples);
  scene.add(gate);
  return gate;
}
