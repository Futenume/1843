# Natural Earth II（tile map: geographic, z=2 → 8x4 tiles of 256）を1枚にする
import sys, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.new('RGB', (2048, 1024))
for x in range(8):
    for y in range(4):
        t = Image.open(os.path.join(src, '2', str(x), str(y) + '.jpg')).convert('RGB')
        im.paste(t, (x * 256, (3 - y) * 256))
im.save(out)
print(im.size)
