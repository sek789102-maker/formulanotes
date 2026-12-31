// ย่อโมเดล GLB ต้นฉบับให้เหมาะกับมือถือ: node tools/prepare-models.mjs <โฟลเดอร์ต้นฉบับ>
// แยกเท็กซ์เจอร์ออกเป็น webp เพื่อโหลดใน WebView แบบ file:// ได้โดยไม่ใช้ fetch
import { NodeIO } from '@gltf-transform/core';
import { weld, simplify, join, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path'; import { createHash } from 'crypto';
const src = process.argv[2], out = path.resolve(import.meta.dirname, '../src/models'), io = new NodeIO().setVertexLayout('separate');
await MeshoptSimplifier.ready; const seen = new Map(), manifest = {};
const RATIO = { Ching: .3, ChapLek: .45, ChapYai: .45, Wot: .5, Phin: .5, PhinBass: .5, KlongHang: .5, PongLang: .6, SteelPongLang: .7, Rammana: .7 };
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.glb')).sort()) {
  const name = f.replace(/^[0-9a-f]{8}-/, '').replace('.glb', ''), doc = await io.read(path.join(src, f)), mats = {};
  for (const m of doc.getRoot().listMaterials()) {
    const e = mats[m.getName()] = { color: m.getBaseColorFactor(), rough: m.getRoughnessFactor(), metal: m.getMetallicFactor() };
    for (const [k, t] of [['map', m.getBaseColorTexture()], ['orm', m.getMetallicRoughnessTexture()], ['normal', m.getNormalTexture()]]) {
      if (!t) continue; const img = t.getImage(), h = createHash('md5').update(img).digest('hex');
      if (!seen.has(h)) { const meta = await sharp(img).metadata(), size = Math.min(k === 'orm' || /Gold/.test(m.getName()) || (k === 'normal' && name !== 'PongLang') ? 512 : 1024, meta.width), file = `${name}_${m.getName()}_${k}.webp`; await sharp(img).removeAlpha().resize(size).webp({ quality: k === 'normal' ? 88 : 84 }).toFile(path.join(out, file)); seen.set(h, file); console.log(file, meta.width, '->', size, fs.statSync(path.join(out, file)).size); }
      e[k] = seen.get(h);
    }
    m.setBaseColorTexture(null).setMetallicRoughnessTexture(null).setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
  }
  const T = [dedup(), weld()]; if (RATIO[name]) T.push(simplify({ simplifier: MeshoptSimplifier, ratio: RATIO[name], error: .002 }));
  await doc.transform(...T, prune({ keepAttributes: true }));
  const b = await io.writeBinary(doc); fs.writeFileSync(path.join(out, name + '.glb'), b); manifest[name] = mats;
  let tri = 0; doc.getRoot().listMeshes().forEach(m => m.listPrimitives().forEach(p => tri += p.getIndices().getCount() / 3)); console.log('==', name, b.length, 'tri', tri);
}
fs.writeFileSync(path.join(out, 'materials.json'), JSON.stringify(manifest, null, 1));
