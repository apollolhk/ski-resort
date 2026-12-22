#!/bin/bash
# 把 $HD_WORK/out 的母檔壓成遊戲用的檔案，放進 winter/hd/。用法：bash scripts/hd/encode.sh [ground|snow|trees|sky|models|all]
set -e
W=${HD_WORK:-$HOME/AgentWork/滑雪遊戲/naeba-hd}; HERE=$(cd "$(dirname "$0")/../.." && pwd); D=$HERE/winter/hd; mkdir -p "$D"; WHAT=${1:-all}; cd "$W"
enc(){ nice -n 6 tools/bin/toktx --t2 --encode uastc --uastc_quality 2 --uastc_rdo_l $3 --zcmp 20 --genmipmap --assign_oetf $4 --threads 3 "$D/$2" out/$1; }
want(){ [ $WHAT = all ] || [ $WHAT = $1 ]; }
if want ground; then .venv/bin/python - "$D" <<'PY' &
import sys;from PIL import Image;Image.MAX_IMAGE_PIXELS=None
for n,s,q in (('core',(6000,4400),87),('mid',(4096,4096),86),('far',(4096,4096),86)):
    im=Image.open(f'out/ground-{n}.png').convert('RGB');im=im if im.size==s else im.resize(s,Image.LANCZOS);im.save(f'{sys.argv[1]}/ground-{n}.jpg',quality=q,subsampling=0,optimize=True)
PY
fi
if want snow; then enc snow-groom.png snow-groom.ktx2 1 linear & enc snow-wild.png snow-wild.ktx2 1.5 linear & enc rock.png rock.ktx2 1.5 linear & fi
if want sky; then cp out/sky-{day,dusk,cloud,night}.jpg "$D/"; fi
wait
if want trees; then enc tree-color.png tree-color.ktx2 3 srgb & enc tree-normal.png tree-normal.ktx2 2 linear & enc twig.png twig.ktx2 2 srgb & wait; .venv/bin/python "$HERE/scripts/hd/squeeze.py" out/tree-near.bin "$D/tree-near.zip" --grid 1024; fi
if want models && [ -f out/blender-hd.bin ]; then .venv/bin/python "$HERE/scripts/hd/squeeze.py" out/blender-hd.bin "$D/models.zip"; cp out/light-twin.jpg out/light-concourse.jpg "$D/"; fi
ls -l "$D" | awk '{print $5,$9;s+=$5}END{print s,"total"}'
