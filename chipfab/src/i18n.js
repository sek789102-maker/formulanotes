// สองภาษา: ข้อความในโค้ดใช้ tr('ไทย', 'English') ส่วนข้อมูลในตารางสลับตรงที่เก็บ ตามรูปแบบเดียวกันใน en.js
import * as EN from './en.js'; import { RES, MACH, NODES, CUST, UPG, QUESTS } from './data.js'; import { PARTS, LESSONS, SEC } from './learn.js';
export let lang = 'th'; export const tr = (th, en) => lang === 'en' ? en : th;
const pairs = [];
export function reg(o, en) { for (const k in en) { const v = en[k]; if (v === undefined) continue; if (o[k] === undefined) throw Error('คำแปลเกิน: ' + k); if (typeof v === 'string') pairs.push([o, k, o[k], v]); else reg(o[k], v); } }
for (const [o, en] of [[RES, EN.RES], [MACH, EN.MACH], [NODES, EN.NODES], [CUST, EN.CUST], [UPG, EN.UPG], [QUESTS, EN.QUESTS], [PARTS, EN.PARTS], [LESSONS, EN.LESSONS], [SEC, EN.SEC]]) reg(o, en);
export function setLang(l) { lang = l === 'en' ? 'en' : 'th'; for (const [o, k, th, en] of pairs) o[k] = lang === 'en' ? en : th; }
