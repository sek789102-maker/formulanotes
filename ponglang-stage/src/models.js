// โหลดโมเดลเครื่องดนตรีที่ฝังมาในไฟล์เกม
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import data from 'models:all';
const cache = new Map();
function texture(file, srgb) {
  const key = file + srgb; if (!cache.has(key)) cache.set(key, new Promise((ok, no) => { const i = new Image(); i.onload = () => { const t = new THREE.Texture(i); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; ok(t); }; i.onerror = () => no(new Error('โหลดภาพ ' + file + ' ไม่ได้')); i.src = data.tex[file]; })); return cache.get(key);
}
export async function loadModels() {
  const loader = new GLTFLoader(), out = {};
  await Promise.all(Object.keys(data.glb).map(async name => {
    const u8 = data.glb[name], g = await loader.parseAsync(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength), '');
    const mats = {};
    for (const [n, m] of Object.entries(data.mats[name])) {
      const [map, orm, normal] = await Promise.all([m.map && texture(m.map, true), m.orm && texture(m.orm, false), m.normal && texture(m.normal, false)]);
      mats[n] = new THREE.MeshStandardMaterial({ name: n, color: new THREE.Color().fromArray(m.color), roughness: m.rough, metalness: m.metal, map: map || null, roughnessMap: orm || null, metalnessMap: orm || null, normalMap: normal || null, normalScale: new THREE.Vector2(1, 1) });
    }
    g.scene.traverse(o => { if (o.isMesh) { o.material = mats[o.material.name]; o.castShadow = o.receiveShadow = true; } });
    out[name] = g.scene;
  }));
  return out;
}
