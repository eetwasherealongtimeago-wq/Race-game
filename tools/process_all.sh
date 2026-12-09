#!/bin/bash
# usage: tools/process_all.sh <raw-dir> <work-dir> [id...]
RAW=$1; WORK=$2; shift 2
mkdir -p "$WORK"
python3 - "$RAW" "$WORK" "$@" <<'PY'
import json,subprocess,sys,os
raw,work=sys.argv[1],sys.argv[2]; only=set(sys.argv[3:])
cars=json.load(open('tools/cars_src.json'))
for c in cars:
    if only and c['id'] not in only: continue
    cfg={k:v for k,v in c.items() if k not in('id','uid')}
    r=subprocess.run(['python3','tools/process_car.py',f"{raw}/{c['uid']}/scene.gltf",f"{work}/{c['id']}.raw.glb",f"{work}/{c['id']}.json",json.dumps(cfg)],capture_output=True,text=True)
    tail=[l for l in (r.stdout+r.stderr).splitlines() if l.startswith('OK') or l.startswith('FRONT') or 'FAILED' in l or 'Error' in l]
    print(c['id'],r.returncode,tail[-3:],flush=True)
PY
