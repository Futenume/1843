#!/bin/bash
# 現実の地図のデータの材料を集める：bash tools/realmap/fetch.sh <集める先のフォルダ>
# あわせて 600MB ほど。もう一度動かすと、足りないものだけを集める。使うもの：curl・node・tar・python3（Pillow）
set -euo pipefail
D="${1:?集める先のフォルダを書いてください}"; HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$D/ne" "$D/t5" "$D/t7" "$D/t9" "$D/t10" "$D/t11" "$D/t12" "$D/cesium"

# 1. Natural Earth（国・都道府県・町・川・湖・地名）
NE=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master
for n in ne_10m_admin_0_countries_jpn ne_10m_admin_1_states_provinces ne_10m_populated_places ne_10m_geography_marine_polys \
  ne_10m_geography_regions_elevation_points ne_10m_geography_regions_polys ne_10m_lakes ne_10m_lakes_europe \
  ne_10m_rivers_lake_centerlines ne_10m_rivers_europe ne_10m_rivers_north_america \
  ne_10m_rivers_lake_centerlines_scale_rank ne_50m_rivers_lake_centerlines_scale_rank ne_10m_minor_islands; do
  [ -s "$D/ne/$n.geojson" ] || curl -fsS --retry 4 -o "$D/ne/$n.geojson" "$NE/geojson/$n.geojson"
done
for f in README.md LICENSE.md VERSION; do [ -s "$D/ne/$f" ] || curl -fsS --retry 4 -o "$D/ne/$f" "$NE/$f"; done

# 2. 高さのタイル（terrarium 形式）
node "$HERE/prep.mjs" lists "$D"
tile() { [ -s "$1/$3_$4.png" ] || curl -fsS --retry 4 -o "$1/$3_$4.png" "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/$2/$3/$4.png"; }
export -f tile
for z in 5 7 9 10 11 12; do xargs -P 8 -L 1 bash -c 'tile "$0" "$1" "$2" "$3"' "$D/t$z" "$z" < "$D/t$z.list"; done
node "$HERE/prep.mjs" heights "$D"
node "$HERE/prep.mjs" isles "$D"         # 日本の小さな島を読み直す（3分ほど）
node "$HERE/prep.mjs" isles-world "$D"   # 外国の小さな島を読み直す（10分ほど）

# 3. Natural Earth II（地面のようす）。配布の zip は大きいので、Cesium に入っている小さなタイルを使う
if [ ! -s "$D/ne2.png" ]; then
  [ -s "$D/cesium/cesium.tgz" ] || curl -fsS --retry 4 -o "$D/cesium/cesium.tgz" https://registry.npmjs.org/cesium/-/cesium-1.148.1.tgz
  mkdir -p "$D/cesium/x"; tar xzf "$D/cesium/cesium.tgz" -C "$D/cesium/x" --strip-components=6 package/Build/Cesium/Assets/Textures/NaturalEarthII
  python3 -I "$HERE/ne2.py" "$D/cesium/x" "$D/ne2.png"
fi
echo "集め終わりました。次は： node tools/realmap/build.mjs $D"
