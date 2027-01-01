// ขอบเขตของแผนที่แสงบนพื้น (ใช้ร่วมกันระหว่าง shader กับตัวอบแสง)
import { MX0, CX1, CZ } from './data.js';
export const FLOOR = { x0: MX0 - 1, x1: CX1 + 1, z0: -CZ - 1, z1: CZ + 1, w: 2528, h: 1439 }, GND = { x0: -256, x1: -32, z0: 96, z1: 166, w: 1120, h: 348 };
