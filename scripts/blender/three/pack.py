"""Store skin weights and vertex colours as bytes. The exporter writes floats and shorts, four and two times the size.

    python scripts/blender/three/pack.py public/assets/characters/*.glb

`export` in `build_characters.py` does this to every character it writes. Doing it twice changes nothing.
"""

import json
import struct
import sys

FORMATS = {5121: ('B', 1, 255), 5123: ('H', 2, 65535), 5126: ('f', 4, 1)}


def pack(path):
    with open(path, 'rb') as handle:
        data = handle.read()
    size = struct.unpack_from('<I', data, 12)[0]
    gltf = json.loads(data[20:20 + size])
    blob = data[28 + size:]
    small = {}
    for mesh in gltf.get('meshes', []):
        for part in mesh['primitives']:
            for name, index in part['attributes'].items():
                accessor = gltf['accessors'][index]
                if name not in ('WEIGHTS_0', 'COLOR_0') or accessor['type'] != 'VEC4' or accessor['componentType'] == 5121 or index in small:
                    continue
                view = gltf['bufferViews'][accessor['bufferView']]
                letter, width, top = FORMATS[accessor['componentType']]
                if view.get('byteStride', width * 4) != width * 4 or view['byteLength'] != accessor['count'] * width * 4:
                    continue  # shared or interleaved: leave it be
                values = struct.unpack_from(f"<{accessor['count'] * 4}{letter}", blob, view.get('byteOffset', 0))
                out = bytearray(max(0, min(255, round(v / top * 255))) for v in values)
                if name == 'WEIGHTS_0':
                    for i in range(0, len(out), 4):  # the four must still make a whole
                        four = out[i:i + 4]
                        out[i + max(range(4), key=four.__getitem__)] += 255 - sum(four)
                small[index] = accessor['bufferView'], bytes(out)
    if not small:
        return
    fresh = {view: raw for view, raw in small.values()}
    for index in small:
        accessor = gltf['accessors'][index]
        accessor.update(componentType=5121, normalized=True)
        accessor.pop('min', None)
        accessor.pop('max', None)
    body = bytearray()
    for i, view in enumerate(gltf['bufferViews']):
        start = view.get('byteOffset', 0)
        raw = fresh.get(i, blob[start:start + view['byteLength']])
        view.update(byteOffset=len(body), byteLength=len(raw))
        body += raw + b'\0' * (-len(raw) % 4)
    gltf['buffers'][0]['byteLength'] = len(body)
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as handle:
        handle.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(text) + len(body), len(text), 0x4E4F534A) + text + struct.pack('<II', len(body), 0x004E4942) + body)


if __name__ == '__main__':
    for path in sys.argv[1:]:
        pack(path)
