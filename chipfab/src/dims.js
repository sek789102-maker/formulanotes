// ขอบเขตของแผนที่แสงบนพื้น (ใช้ร่วมกันระหว่าง shader กับตัวอบแสง)
import { MAT_X0, FAB_X1 } from './data.js';
export const FLOOR = { x0: MAT_X0 - 1, x1: FAB_X1 + 1, z0: -16, z1: 16, w: 1024, h: 288 }, GND = { x0: -112, x1: 112, z0: -64, z1: 64, w: 1120, h: 640 };
