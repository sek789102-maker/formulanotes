// ข้อมูลทั้งหมดของเกม: เครื่องจักร, โหนดการผลิต, วัตถุดิบ, ลูกค้า, อัปเกรด
// หน่วยเงิน = ล้านดอลลาร์ (M$)  |  1 กล่อง (lot) ในเกม = เวเฟอร์ 300 มม. 1,000 แผ่น

export const RES = {
  sand:   { name: 'ทรายควอตซ์', unit: 'ตัน', price: 0.012, pack: 20, color: 0xe2cfa4, info: 'SiO₂ ความบริสุทธิ์สูง ต้นทางของซิลิคอนทั้งหมด' },
  carbon: { name: 'ถ่านโค้ก',   unit: 'ตัน', price: 0.018, pack: 10, color: 0x3a3a3c, info: 'ใช้ดึงออกซิเจนออกจากทรายในเตาอาร์ค' },
  resist: { name: 'สารไวแสง',   unit: 'ถัง', price: 0.025, pack: 20, color: 0xf0a020, info: 'Photoresist เคลือบเวเฟอร์ก่อนฉายแสง' },
  gas:    { name: 'แก๊สกระบวนการ', unit: 'ถัง', price: 0.016, pack: 20, color: 0x4aa3a0, info: 'HCl, SiH₄, NF₃, H₂ สำหรับเคลือบฟิล์มและกัดลาย' },
  metal:  { name: 'ทองแดง+สลารี', unit: 'ชุด', price: 0.03, pack: 10, color: 0xc77743, info: 'ทองแดงชุบเดินสาย และน้ำยาขัด CMP' },
  tin:    { name: 'ดีบุกบริสุทธิ์', unit: 'กก.', price: 0.12, pack: 10, color: 0xb9c3cc, info: 'หลอมเป็นหยดราว 30 ไมครอน ให้เลเซอร์ยิงจนเกิดแสง EUV' },
};

// w = ความกว้างของช่องเครื่อง, size = ขนาดตัวเครื่อง (กว้าง,สูง,ลึก)
export const MACH = {
  arc:     { zone: 'mat', name: 'เตาอาร์คไฟฟ้า', short: 'หลอมทราย', cost: 4, dur: 13, use: { sand: 4.8, carbon: 2 }, w: 7.6, size: [6, 5, 4.4], accent: 0xff7a1a,
    head: 'ทราย → ซิลิคอน 98%', real: 'ทรายควอตซ์ (SiO₂) กับถ่านโค้กถูกหลอมด้วยอาร์คไฟฟ้าที่ราว 2,000 °C คาร์บอนดึงออกซิเจนออกไปเป็น CO เหลือซิลิคอนเกรดโลหะ บริสุทธิ์ราว 98–99% ซึ่งยังสกปรกเกินไปสำหรับทำชิป', eq: 'SiO₂ + 2C → Si + 2CO' },
  siemens: { zone: 'mat', name: 'เตาซีเมนส์', short: 'ทำบริสุทธิ์', cost: 5, dur: 15, use: { gas: 2 }, w: 6.8, size: [5.4, 5, 4], accent: 0xff9a4a,
    head: 'ซิลิคอน 98% → 99.999999999%', real: 'เปลี่ยนซิลิคอนเป็นแก๊สไตรคลอโรซิเลน (SiHCl₃) กลั่นแยกสิ่งเจือปน แล้วปล่อยเข้าเตาให้ซิลิคอนเกาะบนแท่งร้อนราว 1,100 °C จนอ้วนขึ้นเรื่อยๆ ได้โพลีซิลิคอนบริสุทธิ์ระดับ 9–11 ตัวเก้า', eq: 'SiHCl₃ + H₂ → Si + 3HCl' },
  cz:      { zone: 'mat', name: 'เครื่องดึงผลึก CZ', short: 'ดึงผลึก', cost: 5, dur: 16, use: {}, w: 5.6, size: [3.8, 6.8, 3.8], accent: 0xffb15c,
    head: 'โพลีซิลิคอน → แท่งผลึกเดี่ยว', real: 'วิธี Czochralski: หลอมโพลีซิลิคอนที่ 1,414 °C ในเบ้าควอตซ์ จุ่มผลึกต้นแบบแล้วค่อยๆ หมุนพร้อมดึงขึ้น อะตอมเรียงตัวตามผลึกต้นแบบจนได้แท่งผลึกเดี่ยวขนาด 300 มม.' },
  saw:     { zone: 'mat', name: 'เลื่อยลวด + ขัดเงา', short: 'หั่นเวเฟอร์', cost: 3, dur: 11, use: {}, w: 6, size: [4.8, 2.7, 3.4], accent: 0x8fb7c9,
    head: 'แท่งผลึก → เวเฟอร์เปล่า 8 กล่อง', real: 'ลวดเพชรหลายร้อยเส้นหั่นแท่งผลึกเป็นแผ่นหนาไม่ถึง 1 มม. พร้อมกัน แล้วขัดด้วยเคมีและกล (CMP) จนผิวเรียบระดับอะตอม เนื้อซิลิคอนเกือบครึ่งหายไปเป็นผงเลื่อย' },

  dep:     { zone: 'fab', name: 'เครื่องเคลือบฟิล์ม CVD/ALD', short: 'เคลือบฟิล์ม', cost: 5, dur: 5, use: { gas: 1 }, w: 6.8, size: [5.4, 3, 4.4], accent: 0x3aa6a0,
    head: 'สร้างชั้นฟิล์มบางบนเวเฟอร์', real: 'ปล่อยแก๊สให้ทำปฏิกิริยาบนผิวเวเฟอร์จนเกิดชั้นฟิล์มฉนวนหรือตัวนำ ถ้าเป็น ALD จะวางทีละชั้นอะตอม คุมความหนาได้ละเอียดกว่า 1 นาโนเมตร' },
  track:   { zone: 'fab', name: 'เครื่องเคลือบสารไวแสง', short: 'สารไวแสง', cost: 4, dur: 2.6, use: { resist: 1 }, w: 6, size: [4.8, 2.7, 3.6], accent: 0xf0a020,
    head: 'หยดสารไวแสงแล้วหมุน', real: 'หยดสารไวแสงกลางแผ่นแล้วหมุนเร็วหลายพันรอบต่อนาทีให้แผ่บางเท่ากันทั้งแผ่น จากนั้นอบ โซนนี้ใช้ไฟสีเหลืองทั้งหมด เพราะแสงขาวจะทำให้สารไวแสงเสีย' },
  krf:     { zone: 'fab', litho: 1, name: 'เครื่องฉายแสง DUV KrF', short: 'DUV 248', cost: 12, dur: 3.6, use: {}, w: 7, size: [5.8, 3.4, 4.2], accent: 0x5a7bff,
    head: 'แสงเลเซอร์ 248 นาโนเมตร', real: 'เลเซอร์คริปทอนฟลูออไรด์ความยาวคลื่น 248 นม. ส่องผ่านแผ่นลาย (reticle) แล้วเลนส์ย่อภาพลง 4 เท่าไปลงบนเวเฟอร์ ทีละช่อง สแกนไปทั้งแผ่น' },
  arfi:    { zone: 'fab', litho: 1, name: 'เครื่องฉายแสง DUV จุ่มน้ำ ArFi', short: 'DUV 193i', cost: 75, dur: 4, use: {}, w: 7, size: [5.8, 3.4, 4.2], accent: 0x2f9bff,
    head: 'แสง 193 นาโนเมตร + ชั้นน้ำ', real: 'ใช้เลเซอร์อาร์กอนฟลูออไรด์ 193 นม. และมีน้ำบริสุทธิ์คั่นระหว่างเลนส์กับเวเฟอร์ น้ำช่วยหักเหแสงให้โฟกัสได้คมขึ้น (NA 1.35) โหนด 7 นม. รุ่นแรกใช้เครื่องนี้ฉายซ้ำหลายรอบต่อชั้น' },
  euv:     { zone: 'fab', litho: 1, name: 'เครื่องฉายแสง EUV', short: 'EUV 13.5', cost: 200, dur: 7.5, use: { tin: 0.5 }, w: 12, size: [10.6, 4.2, 4.6], accent: 0x8a5cff,
    head: 'ยิงหยดดีบุกให้เกิดแสง 13.5 นาโนเมตร', real: 'หยดดีบุกหลอมเหลวขนาดราว 30 ไมครอน ถูกปล่อยราว 50,000 หยดต่อวินาที เลเซอร์ CO₂ ยิงหยดละสองครั้ง: นัดแรกตบให้แบน นัดที่สองทำให้กลายเป็นพลาสมาร้อนกว่า 200,000 °C ปล่อยแสง EUV ออกมา แสงนี้ถูกอากาศและแก้วดูดกลืน จึงต้องอยู่ในสุญญากาศและใช้กระจกโมลิบดีนัม/ซิลิคอนหลายสิบชั้นแทนเลนส์ สะท้อนได้ราว 70% ต่อบาน แสงที่ไปถึงเวเฟอร์จึงเหลือเพียงไม่กี่เปอร์เซ็นต์' },
  hina:    { zone: 'fab', litho: 1, name: 'เครื่องฉายแสง High-NA EUV', short: 'High-NA', cost: 380, dur: 7.5, use: { tin: 0.8 }, w: 13, size: [11.6, 4.6, 4.8], accent: 0xd14bd8,
    head: 'EUV กระจกใหญ่ขึ้น NA 0.55', real: 'ใช้แสง 13.5 นม. เหมือน EUV เดิม แต่กระจกใหญ่ขึ้นมาก รับแสงมุมกว้างกว่า (NA 0.55 จากเดิม 0.33) วาดเส้นละเอียดได้ราว 8 นม. ในการฉายครั้งเดียว เครื่องหนักราว 150 ตัน' },
  etch:    { zone: 'fab', name: 'เครื่องกัดพลาสมา', short: 'กัดลาย', cost: 5, dur: 3.6, use: { gas: 1 }, w: 6.8, size: [5.4, 3, 4.4], accent: 0xb04bff,
    head: 'กัดส่วนที่ไม่ต้องการออก', real: 'แก๊สฟลูออรีนหรือคลอรีนถูกทำให้เป็นพลาสมา แล้วเร่งไอออนให้พุ่งตรงลงกัดเฉพาะส่วนที่สารไวแสงเปิดไว้ ได้ร่องลึกผนังตั้งฉากระดับนาโนเมตร' },
  implant: { zone: 'fab', name: 'เครื่องยิงไอออน', short: 'ยิงไอออน', cost: 4, dur: 3.2, use: { gas: 0.5 }, w: 7.4, size: [6.2, 2.9, 4], accent: 0x35c8e8,
    head: 'ฝังโบรอน/ฟอสฟอรัสให้เป็นทรานซิสเตอร์', real: 'เร่งไอออนโบรอน ฟอสฟอรัส หรืออาร์เซนิกด้วยไฟฟ้าแรงสูง ผ่านแม่เหล็กโค้งเพื่อคัดเฉพาะไอออนที่ต้องการ แล้วฝังลงในซิลิคอนเพื่อกำหนดบริเวณนำไฟฟ้า จากนั้นอบซ่อมผลึก' },
  metal:   { zone: 'fab', name: 'ชุบทองแดง + ขัด CMP', short: 'เดินสาย', cost: 5, dur: 4.4, use: { metal: 0.6 }, w: 6.8, size: [5.4, 2.8, 4], accent: 0xd07a3c,
    head: 'เดินสายทองแดงเชื่อมทรานซิสเตอร์', real: 'ชุบทองแดงลงในร่องที่กัดไว้ แล้วขัดส่วนเกินออกจนเรียบด้วยแป้นหมุนกับน้ำยาสลารี ชิปสมัยใหม่มีสายทองแดงซ้อนกันสิบกว่าชั้น' },
  metro:   { zone: 'fab', name: 'เครื่องตรวจจุดบกพร่อง', short: 'ตรวจวัด', cost: 9, dur: 3, use: {}, w: 5.4, size: [4, 2.7, 3.4], accent: 0x44c07a, optional: true,
    head: 'หาตำหนิเล็กกว่าไวรัส', real: 'ใช้แสงและลำอิเล็กตรอนสแกนหาฝุ่น รอยขาด และลายเหลื่อมกัน ข้อมูลที่ได้ใช้ปรับเครื่องอื่นทันที ในเกมลดความหนาแน่นตำหนิลง 28%' },
  pack:    { zone: 'fab', name: 'ทดสอบ ตัด และบรรจุ', short: 'ตัด+บรรจุ', cost: 4, dur: 4.5, use: {}, w: 7, size: [5.8, 2.6, 3.8], accent: 0xe8c33a,
    head: 'เวเฟอร์ → ชิปพร้อมขาย', real: 'ใช้เข็มจิ้มทดสอบทุกดาย ทำแผนที่ว่าดายไหนเสีย แล้วตัดด้วยใบเพชรหรือเลเซอร์ คัดเฉพาะดายดีไปติดบนฐานและครอบบรรจุภัณฑ์' },
};
export const ORDER = ['arc','siemens','cz','saw','dep','track','krf','arfi','euv','hina','etch','implant','metal','metro','pack'];

// ---------- ผังโรงงาน (เมตร) ----------
// ห้องสะอาดกว้างเท่าโรงงานจริงหนึ่งเฟส 288 x 204 ม. วางบนตาราง 12 ม. แบ่งตามแนวยาวเป็นโซนละหนึ่งขั้นตอน มีทางเดินหลักอยู่กลางห้อง (z = 0)
// ทิศตะวันตกต่อกับโรงวัตถุดิบ 72 x 114 ม. เพดานสูง 12 ม. ทุกเครื่องหันหน้าไปทาง +z
export const GRID = 12, CX0 = -108, CX1 = 180, CZ = 102, MX0 = -180, MX1 = CX0, MZ0 = -12, MZ1 = CZ, H = 6.4, HM = 12, RAIL = 5.15, LANE = 3.6;
const COLS = { dep: 2, track: 2, krf: 2, arfi: 2, euv: 3, hina: 3, etch: 2, implant: 2, metal: 2, metro: 2, pack: 2 }, MROW = { arc: 78, siemens: 55, cz: 33, saw: 13 }, MPITCH = 8, MCOL = 8;
export const ROWN = 8; // จำนวนแถวเครื่องต่อฝั่งของทางเดินหลัก
// แถวของห้องสะอาด: ใกล้ทางเดินหลักก่อน สลับเหนือใต้
export const ROWZ = Array.from({ length: ROWN * 2 }, (_, i) => (i % 2 ? 1 : -1) * ((i >> 1) + 1) * GRID);
export const BAY = {}, SLOT = {};
{ let x = CX0; for (const k of ORDER) { const mat = MACH[k].zone === 'mat'; if (mat) { const z = MROW[k], L = []; for (let i = 0; i < MCOL; i++) { const j = i % 2 ? (i + 1) / 2 : -i / 2; L.push({ x: (MX0 + MX1) / 2 - 4 + j * MPITCH, z }); } SLOT[k] = L; BAY[k] = { x0: MX0, x1: MX1, x: (MX0 + MX1) / 2, z, lane: MX1 - 2.4 }; }
  else { const w = COLS[k] * GRID, n = Math.floor((w - LANE) / MACH[k].w + .02), g = (w - LANE) / n, c = [...Array(n).keys()].sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2) || a - b); SLOT[k] = ROWZ.flatMap(z => c.map(i => ({ x: x + LANE + (i + .5) * g, z: z - 1 }))); BAY[k] = { x0: x, x1: x + w, x: x + w / 2, z: 0, lane: x + LANE / 2 }; x += w; } MACH[k].slots = SLOT[k].length; } }
export const Y0 = BAY.track.x0, Y1 = BAY.hina.x1; // โซนไฟเหลือง
export const slotPos = (type, slot) => SLOT[type][slot] || SLOT[type][0];
export const portPos = (type, slot) => { const p = slotPos(type, slot); return { x: p.x, z: p.z + MACH[type].size[2] / 2 + 0.55 }; };
// ระยะขนส่งที่ระบบผลิตใช้คิดเวลา: ย่อจากผังจริง เพราะเวลาในเกมเดินเร็วกว่าจริงมาก ถ้าใช้ระยะจริงรถรางจะกลายเป็นคอขวดของทุกเครื่อง
const HX = {}, HZ = [3.7, -3.9, 11.2, -11.4]; { let x = -52; for (const k of ORDER) { if (k === 'dep') x += 3; HX[k] = x + MACH[k].w / 2; x += MACH[k].w; } }
export const haul = (a, sa, b, sb) => { const q = (k, s) => Math.abs(HZ[s % 4] + MACH[k].size[2] / 2 + .55); return Math.abs(HX[a] - HX[b]) + q(a, sa) + q(b, sb); };

// โหนด: area = พื้นที่ดาย มม², wafer = ราคาเวเฟอร์สำเร็จ $ต่อแผ่น, d0/floor = ตำหนิต่อ ซม²
const P1 = (l) => [l], P2 = (l) => [l, l];
export const NODES = {
  n130: { name: '130 นม.', product: 'ชิปจัดการพลังงาน', area: 12, wafer: 1300, d0: .5, floor: .10, rd: 0,  loops: [P1('krf'), P1('krf')], color: 0x7f9aa8 },
  n40:  { name: '40 นม.',  product: 'ชิป Wi-Fi / บลูทูธ', area: 25, wafer: 2500, d0: .7, floor: .10, rd: 25, loops: [P1('arfi'), P1('krf'), P1('krf')], color: 0x4aa3a0 },
  n28:  { name: '28 นม.',  product: 'ชิปรถยนต์ไฟฟ้า', area: 60, wafer: 3300, d0: .7, floor: .09, rd: 60, loops: [P1('arfi'), P1('arfi'), P1('krf')], color: 0x3f8f5c },
  n7:   { name: '7 นม.',   product: 'ชิปมือถือ', area: 85, wafer: 9600, d0: .9, floor: .09, rd: 150, loops: [P2('arfi'), P2('arfi'), P1('arfi'), P1('krf')], color: 0x2f7bd0 },
  n5:   { name: '5 นม.',   product: 'ชิปมือถือเรือธง', area: 105, wafer: 16500, d0: .8, floor: .08, rd: 300, loops: [P1('euv'), P1('euv'), P1('arfi'), P1('krf')], color: 0x7a55f0 },
  n3:   { name: '3 นม.',   product: 'ชิปโน้ตบุ๊ก', area: 140, wafer: 20000, d0: .85, floor: .08, rd: 600, loops: [P1('euv'), P1('euv'), P1('euv'), P1('arfi')], color: 0xa04be0 },
  n2:   { name: '2 นม.',   product: 'ชิปเซิร์ฟเวอร์', area: 240, wafer: 30000, d0: .8, floor: .07, rd: 1100, loops: [P1('euv'), P1('euv'), P1('euv'), P1('euv'), P1('arfi')], color: 0xd0459a },
  n14a: { name: '1.4 นม.', product: 'ชิป AI', area: 420, wafer: 45000, d0: .75, floor: .06, rd: 2000, loops: [P1('hina'), P1('euv'), P1('euv'), P1('hina'), P1('arfi')], color: 0xe0503a },
};
export const NODE_ORDER = Object.keys(NODES);

// จำนวนดายต่อแผ่น 300 มม. (สูตรมาตรฐาน)
export const diesPerWafer = (S) => Math.floor(Math.PI * 150 * 150 / S - Math.PI * 300 / Math.sqrt(2 * S));
// ผลผลิต (yield) แบบ Murphy: ((1-e^-AD)/AD)²
export const murphy = (S, D) => { const a = S / 100 * D; return a < 1e-6 ? 1 : ((1 - Math.exp(-a)) / a) ** 2; };
for (const k of NODE_ORDER) { const n = NODES[k]; n.dpw = diesPerWafer(n.area); n.price = n.wafer * 1000 / 1e6 / (n.dpw * 1000 * murphy(n.area, n.floor * 1.2)); }

export function routeFor(id) {
  const L = NODES[id].loops, r = [];
  L.forEach((passes, i) => {
    r.push({ s: 'dep', l: i });
    for (const p of passes) { r.push({ s: 'track', l: i }, { s: p, l: i }, { s: 'etch', l: i }); }
    r.push({ s: i < Math.ceil(L.length / 2) ? 'implant' : 'metal', l: i });
  });
  r.push({ s: 'metro', l: L.length - 1 }, { s: 'pack', l: L.length - 1 });
  return r;
}
export const ROUTES = Object.fromEntries(NODE_ORDER.map(k => [k, routeFor(k)]));

// ลูกค้าสมมติทั้งหมด
export const CUST = [
  { name: 'มะม่วงโมบาย', color: 0xf2a51a, likes: ['n7', 'n5', 'n3'] },
  { name: 'NeuraVolt AI', color: 0x5bb52b, likes: ['n5', 'n2', 'n14a'] },
  { name: 'สยามอีวีมอเตอร์', color: 0xd8402f, likes: ['n28', 'n130'] },
  { name: 'Orbita Sat', color: 0x2b5fc4, likes: ['n28', 'n40', 'n130'] },
  { name: 'บ้านฉลาดโฮม', color: 0x23a59a, likes: ['n40', 'n130'] },
  { name: 'กรุงเทพคลาวด์', color: 0x3d4aa8, likes: ['n3', 'n2', 'n14a'] },
  { name: 'PixelForge', color: 0xb03bc0, likes: ['n7', 'n5', 'n3', 'n2'] },
  { name: 'Kaido Robotics', color: 0x5f6b72, likes: ['n28', 'n7', 'n14a'] },
];

export const UPG = {
  clean:  { name: 'ห้องสะอาด', max: 3, cost: [15, 90, 400], desc: ['ISO 5 → ISO 4: ฝุ่นน้อยลง ตำหนิลด 25%', 'ISO 4 → ISO 3: ตำหนิลดรวม 42%', 'ISO 3 → ISO 2: ตำหนิลดรวม 55%'] },
  autobuy:{ name: 'ฝ่ายจัดซื้อ', max: 1, cost: [10], desc: ['ซื้อวัตถุดิบเองเมื่อใกล้หมด'] },
  autopm: { name: 'ทีมวิศวกรซ่อมบำรุง', max: 1, cost: [18], desc: ['ส่งช่างดูแลเครื่องเองก่อนเครื่องเสื่อม'] },
  autoship:{ name: 'ฝ่ายจัดส่ง', max: 1, cost: [25], desc: ['ส่งของเองทันทีที่ชิปครบออเดอร์'] },
  oht:    { name: 'รถรางขนเวเฟอร์', max: 3, cost: [12, 50, 180], desc: ['รถรางเร็วขึ้น 40%', 'รถรางเร็วขึ้นรวม 80%', 'รถรางเร็วขึ้นรวม 120%'] },
  store:  { name: 'คลังวัตถุดิบ', max: 3, cost: [6, 30, 120], desc: ['ความจุคลัง 250', 'ความจุคลัง 500', 'ความจุคลัง 1,000'] },
  sales:  { name: 'ฝ่ายขาย', max: 3, cost: [20, 110, 450], desc: ['รับออเดอร์พร้อมกันได้ 4 งาน ราคาดีขึ้น 5%', 'รับได้ 5 งาน ราคาดีขึ้น 10%', 'รับได้ 6 งาน ราคาดีขึ้น 15%'] },
};
export const CAPS = [100, 250, 500, 1000];
export const CLEAN = [1, .75, .58, .45];

const has = (t, n = 1) => (s) => s.machines.filter(m => m.type === t).length >= n;
export const QUESTS = [
  { t: 'ซื้อทรายควอตซ์กับถ่านโค้ก', d: 'เปิดแท็บ “วัตถุดิบ” แล้วซื้ออย่างละ 1 ครั้ง', ok: s => s.stats.bought.sand && s.stats.bought.carbon, r: 1, go: 'mat' },
  { t: 'ตั้งเตาอาร์คไฟฟ้า', d: 'หลอมทรายให้เป็นซิลิคอน แตะช่อง + บนพื้น หรือแท็บ “เครื่องจักร”', ok: has('arc'), r: 1, go: 'bay:arc' },
  { t: 'ตั้งเตาซีเมนส์', d: 'ทำซิลิคอนให้บริสุทธิ์ระดับ 11 ตัวเก้า ต้องใช้แก๊สด้วย', ok: has('siemens'), r: 1, go: 'bay:siemens' },
  { t: 'ตั้งเครื่องดึงผลึก', d: 'ดึงแท่งผลึกเดี่ยวขนาด 300 มม.', ok: has('cz'), r: 1, go: 'bay:cz' },
  { t: 'ตั้งเลื่อยลวด', d: 'หั่นแท่งผลึกเป็นเวเฟอร์', ok: has('saw'), r: 1, go: 'bay:saw' },
  { t: 'เตรียมห้องสะอาด', d: 'ตั้งเครื่องเคลือบฟิล์ม และเครื่องเคลือบสารไวแสง', ok: s => has('dep')(s) && has('track')(s), r: 1, go: 'bay:dep' },
  { t: 'ซื้อเครื่องฉายแสง DUV', d: 'หัวใจของโรงงาน เริ่มจากรุ่น KrF 248 นม.', ok: has('krf'), r: 2, go: 'bay:krf' },
  { t: 'เติมให้ครบสายการผลิต', d: 'ตั้งเครื่องกัดพลาสมา ยิงไอออน เดินสาย และตัด+บรรจุ', ok: s => ['etch','implant','metal','pack'].every(k => has(k)(s)), r: 2, go: 'bay:etch' },
  { t: 'ผลิตชิปล็อตแรก', d: 'ซื้อสารไวแสง แก๊ส และทองแดงให้พอ แล้วรอเวเฟอร์วิ่งครบขั้นตอน', ok: s => s.stats.lots >= 1, r: 3, go: 'mat' },
  { t: 'ส่งออเดอร์แรก', d: 'รับงานในแท็บ “ลูกค้า” แล้วกดส่งเมื่อชิปครบ', ok: s => s.stats.shipped >= 1, r: 4, go: 'orders' },
  { t: 'จ้างฝ่ายจัดซื้อ', d: 'ให้ซื้อวัตถุดิบเอง ดูในแท็บ “วิจัย”', ok: s => s.upg.autobuy > 0, r: 3, go: 'rd' },
  { t: 'ก้าวสู่ 40 นม.', d: 'ซื้อเครื่อง DUV จุ่มน้ำ ArFi แล้ววิจัยโหนด 40 นม.', ok: s => s.nodes.n40?.on !== undefined, r: 10, go: 'rd' },
  { t: 'ส่งออเดอร์ครบ 10 งาน', d: 'ลูกค้าเชื่อถือมากขึ้น ออเดอร์ก็ใหญ่ขึ้น', ok: s => s.stats.shipped >= 10, r: 20, go: 'orders' },
  { t: 'ผลิตชิป 7 นม. ด้วย DUV', d: 'ต้องฉายซ้ำสองรอบต่อชั้น คอขวดจะอยู่ที่เครื่อง ArFi', ok: s => (s.nodes.n7?.lots || 0) >= 1, r: 40, go: 'rd' },
  { t: 'ติดตั้ง EUV เครื่องแรก', d: 'ราคา 200 ล้านดอลลาร์ และอย่าลืมซื้อดีบุก', ok: has('euv'), r: 60, go: 'bay:euv' },
  { t: 'ผลิตชิป 5 นม. ด้วย EUV', d: 'วิจัยโหนด 5 นม. แล้วผลิตล็อตแรก', ok: s => (s.nodes.n5?.lots || 0) >= 1, r: 100, go: 'rd' },
  { t: 'ผลิตชิป 2 นม.', d: 'เข้าสู่ยุคทรานซิสเตอร์แบบ GAA', ok: s => (s.nodes.n2?.lots || 0) >= 1, r: 300, go: 'rd' },
  { t: 'ผลิตชิป AI 1.4 นม.', d: 'ต้องมีเครื่อง High-NA EUV', ok: s => (s.nodes.n14a?.lots || 0) >= 1, r: 1000, go: 'rd' },
];
