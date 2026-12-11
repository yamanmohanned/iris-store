/**
 * كاتب ZIP صغير بلا اعتماديات، لحزمة الاستضافة.
 *
 * لماذا لا tar/zip الجاهزة؟ أدوات النظام تختلف بين ويندوز ولينكس، و«tar» في ويندوز يكتب المسارات بالبادئة «./» ويجعل
 * صلاحيات الملفات 666، وبعض مستخرجات الاستضافة (cPanel) تحترم الصلاحيات المكتوبة في الملف: ملف PHP مفتوح للكتابة للجميع
 * يرفضه خادم الاستضافة بخطأ 500 على كثير من الاستضافات المشتركة (suPHP / LiteSpeed). هنا الصلاحيات ثابتة: ملفات 644 ومجلدات 755،
 * والمسارات نسبية بلا «./»، وأسماء الملفات UTF-8.
 *
 * يقرأ أيضاً فهرس الملف (listZip) ليفحص التحقق من الحزمة ما في الـ zip فعلاً لا ما في المجلد.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d) {
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** كل الملفات والمجلدات تحت dir كمسارات نسبية بشرطة مائلة، مرتبة ترتيباً ثابتاً (المجلد قبل محتواه). */
function walk(dir, rel = '') {
  const out = [];
  const names = fs.readdirSync(path.join(dir, rel)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const name of names) {
    const r = rel ? `${rel}/${name}` : name;
    if (fs.statSync(path.join(dir, r)).isDirectory()) {
      out.push({ name: `${r}/`, dir: true });
      out.push(...walk(dir, r));
    } else out.push({ name: r, dir: false });
  }
  return out;
}

/**
 * يكتب zipPath من محتوى dir. exclude: مسارات (نسبية، بشرطة مائلة) تُستثنى.
 * يعيد قائمة أسماء ما كُتب.
 */
export function writeZip(zipPath, dir, { exclude = [] } = {}) {
  const skip = new Set(exclude);
  const entries = walk(dir).filter((e) => !skip.has(e.name));
  const now = dosDateTime(new Date());
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    let data = Buffer.alloc(0);
    let method = 0;
    let packed = data;
    if (!e.dir) {
      data = fs.readFileSync(path.join(dir, e.name));
      packed = data;
      if (data.length > 64) {
        const deflated = zlib.deflateRawSync(data, { level: 9 });
        if (deflated.length < data.length) {
          packed = deflated;
          method = 8;
        }
      }
    }
    const crc = e.dir ? 0 : crc32(data);
    const mode = e.dir ? 0o040755 : 0o100644;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // نسخة الاستخراج المطلوبة
    local.writeUInt16LE(0x0800, 6); // الأسماء UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(now.time, 10);
    local.writeUInt16LE(now.date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, packed);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE((3 << 8) | 20, 4); // أنشأه يونكس: الصلاحيات في السمات الخارجية تُحترم
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(method, 10);
    cen.writeUInt16LE(now.time, 12);
    cen.writeUInt16LE(now.date, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(packed.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(((mode << 16) | (e.dir ? 0x10 : 0)) >>> 0, 38);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += 30 + name.length + packed.length;
  }

  if (entries.length >= 0xffff || offset >= 0xffffffff) throw new Error('الحزمة أكبر من حدود ZIP العادي');
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(zipPath, Buffer.concat([...chunks, cd, end]));
  return entries.map((e) => e.name);
}

/** فهرس الملف: [{ name, mode, size, method }]. */
export function listZip(zipPath) {
  const buf = fs.readFileSync(zipPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ليس ملف ZIP صالحاً: لا نهاية فهرس');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('فهرس ZIP تالف');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const attr = buf.readUInt32LE(p + 38);
    out.push({ name: buf.toString('utf8', p + 46, p + 46 + nameLen), mode: attr >>> 16, size, method });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** يستخرج محتوى ملف واحد (للفحص). */
export function readZipEntry(zipPath, wanted) {
  const buf = fs.readFileSync(zipPath);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (name === wanted) {
      const start = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
      const raw = buf.subarray(start, start + csize);
      return method === 8 ? zlib.inflateRawSync(raw) : raw;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}
