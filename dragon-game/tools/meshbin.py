"""เขียน mesh เป็นไฟล์ไบนารีเล็ก ๆ ที่ฝั่งเกมอ่านได้ตรง ๆ (JSON header + typed arrays)"""
import json, struct
import numpy as np
T = {'f4': np.float32, 'u1': np.uint8, 'i1': np.int8, 'u2': np.uint16, 'u4': np.uint32, 'i2': np.int16}

def write(path, meshes, extra=None):
    blobs, off, head = [], 0, {'meshes': [], 'extra': extra or {}}
    for m in meshes:
        e = {'name': m['name'], 'attrs': {}}
        for k, (arr, ty, norm) in m['attrs'].items():
            a = np.ascontiguousarray(arr, dtype=T[ty])
            b = a.tobytes()
            b += b'\0' * (-len(b) % 4)
            e['attrs'][k] = {'o': off, 'n': int(a.size), 'c': int(a.shape[1]) if a.ndim > 1 else 1, 't': ty, 'norm': norm}
            blobs.append(b)
            off += len(b)
        head['meshes'].append(e)
    h = json.dumps(head, separators=(',', ':')).encode()
    h += b' ' * (-len(h) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sI', b'DMB1', len(h)))
        f.write(h)
        for b in blobs:
            f.write(b)
    print(path, round((8 + len(h) + off) / 1024), 'KB', [(m['name'], len(next(iter(m['attrs'].values()))[0]), m['attrs']['index'][0].size // 3 if 'index' in m['attrs'] else 0) for m in meshes])

def i8n(n):
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return np.c_[np.round(n * 127), np.zeros(len(n))].astype(np.int8)
