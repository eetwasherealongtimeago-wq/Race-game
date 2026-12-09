#!/bin/bash
# Processes + optimizes every car listed in tools/cars_src.json.
RAW=$1; WORK=$2; shift 2
tools/process_all.sh "$RAW" "$WORK" "$@" && for j in "$WORK"/*.json; do id=$(basename "$j" .json); [ -f "$WORK/$id.raw.glb" ] || continue; if [ -n "$*" ] && [[ ! " $* " =~ " $id " ]]; then continue; fi; node tools/optimize_glb.mjs "$WORK/$id.raw.glb" "assets/cars/$id.glb" 1536 1024 | tail -1; cp "$j" "assets/cars/$id.json"; done
