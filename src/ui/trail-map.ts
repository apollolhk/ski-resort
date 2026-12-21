import type { TerrainQuery, SkierPhysicsState, MapPoint } from '../core/types';

export function createTrailMap() {
  const panel = document.createElement('aside');
  panel.className = 'hud-panel trail-map';
  const map = document.createElement('canvas');
  map.width = 288;
  map.height = 440;
  const g = map.getContext('2d')!;
  const marker = document.createElement('span');
  const title = document.createElement('strong');
  title.textContent = 'NAEBA';
  const altitude = document.createElement('b');
  const credits = document.createElement('small');
  credits.innerHTML =
    '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院標高</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
  const plot = document.createElement('div');
  plot.append(map, marker);
  panel.append(title, altitude, plot, credits);
  let base = 0;
  let project = (p: MapPoint) => [p.x, p.z];
  function setTerrain(terrain: TerrainQuery) {
    panel.hidden = !terrain.polylines;
    if (!terrain.polylines) return;
    base = terrain.baseElevationM ?? 0;
    const b = terrain.bounds;
    const scale = Math.min(248 / (b.maxX - b.minX), 410 / (b.maxZ - b.minZ));
    project = (p) => [144 + ((b.maxX + b.minX) / 2 - p.x) * scale, 15 + (p.z - b.minZ) * scale];
    g.clearRect(0, 0, 288, 440);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    function path(points: readonly MapPoint[], color: string, width: number) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      for (const p of points) {
        const [x, y] = project(p);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.setLineDash([4, 6]);
    for (const l of terrain.lifts ?? []) path([l.top, l.base], '#a2b5c8', 2);
    g.setLineDash([]);
    for (const t of terrain.polylines)
      path(t.points, { green: '#4fdfa0', blue: '#56bcff', black: '#f7faff' }[t.trail], 5);
    g.font = 'bold 21px sans-serif';
    g.fillStyle = 'white';
    g.strokeStyle = '#0c1e32';
    g.lineWidth = 5;
    for (const p of terrain.spawns) {
      const [x, y] = project(p);
      const name = p.name.slice(0, 2);
      g.strokeText(name, x - 12, y - 10);
      g.fillText(name, x - 12, y - 10);
    }
  }
  function update(state: SkierPhysicsState) {
    if (panel.hidden) return;
    const [x, y] = project(state);
    marker.style.left = (x / 288) * 100 + '%';
    marker.style.top = (y / 440) * 100 + '%';
    altitude.textContent = Math.round(base + state.terrain.height).toLocaleString() + ' m';
  }
  return { panel, setTerrain, update };
}
