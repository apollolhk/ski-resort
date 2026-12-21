/**
 * 3D 雪場地標與場景物件（Props）：
 * - 4 個出發台木／金屬平台＋幾何分級路牌（綠圓／藍方／黑菱，純幾何無雜亂文字）
 * - 三線雪道邊界標竿（InstancedMesh）＋陡彎橘色 B-Net 安全防撞網
 * - 雙段真實登山纜車（塔柱＋雙向鋼纜＋持續上行／下行移動吊椅）
 * - 山腳阿爾卑斯原木木屋（Base Lodge）＋終點拱門（z = 1155）
 * - 手繪積雪針葉林廣告看板（InstancedBufferGeometry）＋貼地樹影（嚴格避開壓雪雪道）
 */
import * as THREE from 'three';
import type { TerrainQuery, TrailId } from '../core/types';
import { buildSafetyNet } from './safety-net';
import { getTrailPaths } from './terrain';

export interface ResortProps {
  readonly group: THREE.Group;
  update(dt: number): void;
  setQuality(q: 'high' | 'low'): void;
  dispose(): void;
}

const SUN_DIR = new THREE.Vector3(-0.86, 0.4, 0.16).normalize();
const FOG_COLOR = new THREE.Color().setRGB(0.66, 0.76, 0.88);
const FOG_DENSITY = 0.0014;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/* ───────────────────────── 1. 手繪積雪針葉樹貼圖（移植自 v2） ───────────────────────── */

function paintTree(
  g: CanvasRenderingContext2D,
  x0: number,
  W: number,
  H: number,
  seed: number,
): void {
  const r = rng(seed);
  const cx = x0 + W / 2;
  const top = H * 0.015;
  const bot = H * 0.985;
  const greens = ['#12261c', '#172e21', '#1c3626', '#223e2b', '#0d1d15'];
  const lean = (r() - 0.5) * W * 0.03;
  const X = (t: number) => cx + lean * (1 - t);

  g.strokeStyle = '#1d1612';
  g.lineCap = 'round';
  g.lineWidth = W * 0.022;
  g.beginPath();
  g.moveTo(X(0), top);
  g.lineTo(X(1), bot);
  g.stroke();

  type Br = { x: number; y: number; len: number; dir: number; droop: number; t: number };
  const branches: Br[] = [];
  let t = 0.02;
  while (t < 0.965) {
    const spread = W * 0.49 * Math.pow(t, 0.78) * (0.74 + 0.26 * Math.sin(t * 19 + seed));
    const n = 3 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1;
      const len = spread * (0.52 + r() * 0.62) * (r() < 0.1 ? 0.6 : 1);
      branches.push({
        x: X(t),
        y: top + (bot - top) * (t + (r() - 0.5) * 0.012),
        len,
        dir,
        droop: 0.18 + 0.5 * t + r() * 0.22,
        t,
      });
    }
    t += (0.012 + r() * 0.024) * (r() < 0.12 ? 1.8 : 1) * (0.5 + t * 0.7);
  }

  const blade = (b: Br, scale: number, color: string, dy: number) => {
    g.strokeStyle = color;
    g.fillStyle = color;
    const steps = Math.max(5, Math.floor(b.len / 5));
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const x = b.x + b.dir * b.len * u;
      const y = b.y + dy + b.len * b.droop * u * u * 0.9 - b.len * 0.05 * u;
      const w = b.len * 0.17 * (1 - u * 0.72) * scale * (0.8 + r() * 0.5);
      g.lineWidth = Math.max(1, W * 0.0035);
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + b.dir * (r() * w * 0.8), y + w * (0.5 + r() * 0.9));
        g.stroke();
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - b.dir * (r() * w * 0.6), y + w * (0.35 + r() * 0.8));
        g.stroke();
      }
      g.beginPath();
      g.ellipse(x, y + w * 0.32, w * 0.62, w * 0.42, b.dir * 0.3, 0, Math.PI * 2);
      g.fill();
    }
  };

  g.fillStyle = greens[4];
  g.beginPath();
  g.moveTo(X(0), top);
  for (let i = 1; i <= 30; i++) {
    const u = i / 30;
    g.lineTo(
      X(u) + W * 0.27 * Math.pow(u, 0.85) * (0.8 + 0.3 * Math.sin(u * 31 + seed)),
      top + (bot - top) * u * 0.97,
    );
  }
  for (let i = 30; i >= 1; i--) {
    const u = i / 30;
    g.lineTo(
      X(u) - W * 0.27 * Math.pow(u, 0.85) * (0.8 + 0.3 * Math.sin(u * 27 + seed * 2)),
      top + (bot - top) * u * 0.97,
    );
  }
  g.closePath();
  g.fill();

  for (const b of branches) blade({ ...b, len: b.len * 0.74 }, 1.3, greens[4], b.len * 0.04);
  for (const b of branches) blade(b, 1, greens[Math.floor(r() * 4)], 0);

  for (const b of branches) {
    if (r() < 0.32) continue;
    const steps = Math.max(3, Math.floor(b.len / 8));
    const amt = 0.3 + r() * 0.75;
    for (let i = 1; i < steps; i++) {
      const u = i / steps;
      if (u > 0.86 || r() > 0.62 * amt + 0.04) continue;
      const x = b.x + b.dir * b.len * u;
      const y = b.y + b.len * b.droop * u * u * 0.9 - b.len * 0.05 * u;
      const w = b.len * 0.075 * (1 - u * 0.55) * (0.6 + r() * 0.9);
      const hh = w * (0.4 + r() * 0.35);
      const rot = b.dir * (b.droop * u * 1.4 + 0.06);
      g.fillStyle = '#8299b3';
      g.beginPath();
      g.ellipse(x, y + hh * 0.3, w * 1.15, hh * 0.75, rot, 0, Math.PI * 2);
      g.fill();
      for (let q = 0; q < 3; q++) {
        const ox = (r() - 0.5) * w * 1.3;
        const oy = (r() - 0.5) * hh * 0.5;
        g.fillStyle = b.dir < 0 ? '#eef3f8' : '#d3dfeb';
        g.beginPath();
        g.ellipse(x + ox, y + oy + ox * rot * 0.6, w * (0.35 + r() * 0.45), hh * (0.3 + r() * 0.3), rot, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

function buildForest(terrain: TerrainQuery): {
  mesh: THREE.Mesh;
  shadows: THREE.Mesh;
  setQuality(q: 'high' | 'low'): void;
  dispose(): void;
} {
  const TW = 256;
  const TH = 512;
  const c = document.createElement('canvas');
  c.width = TW * 4;
  c.height = TH;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 4; i++) paintTree(ctx, TW * i, TW, TH, 17 + i * 53);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const r = rng(4207);
  // iPos = [x, y, z, height], iMeta = [variant(0..3), tint]
  const posData: number[] = [];
  const metaData: number[] = [];

  const isClearOfTrails = (x: number, z: number): boolean => {
    // 避開所有壓雪雪道與 6m 緩衝帶、以及山腳廣場與纜車終點附近
    for (const {base, top} of terrain.lifts ?? []) {
      const dx = top.x - base.x, dz = top.z - base.z;
      const t = Math.max(0, Math.min(1, ((x-base.x)*dx + (z-base.z)*dz)/(dx*dx+dz*dz)));
      if (Math.hypot(x-base.x-t*dx, z-base.z-t*dz) <= 11) return false;
    }
    if (!terrain.polylines && z > 1105 && Math.abs(x) < 52) return false;
    const s0 = terrain.sample(x, z);
    if (s0.groomed > 0.001) return false;
    // 四向檢查 5m 距離，確保樹冠絕不侵入雪道
    if (
      terrain.sample(x + 5, z).groomed > 0.05 ||
      terrain.sample(x - 5, z).groomed > 0.05 ||
      terrain.sample(x, z + 5).groomed > 0.05 ||
      terrain.sample(x, z - 5).groomed > 0.05
    ) {
      return false;
    }
    return true;
  };

  const b = terrain.bounds;
  for (let k = 0; k < (terrain.polylines ? 16500 : 4200); k++) {
    const x = terrain.polylines ? b.minX+r()*(b.maxX-b.minX) : -178 + r() * 356;
    const z = terrain.polylines ? b.minZ+r()*(b.maxZ-b.minZ) : -25 + r() * 1245;
    if (vnoise(x * 0.022, z * 0.022) < 0.28) continue;
    if (!isClearOfTrails(x, z)) continue;

    const s = terrain.sample(x, z);
    const h = 9.5 + r() * 11.5;
    posData.push(x, s.height - 0.35, z, h);
    metaData.push(Math.floor(r() * 4), 0.74 + r() * 0.38);
  }

  const count = metaData.length / 2;
  const quad = new THREE.PlaneGeometry(1, 1);
  quad.translate(0, 0.5, 0);

  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const iPosAttr = new THREE.InstancedBufferAttribute(new Float32Array(posData), 4);
  const iMetaAttr = new THREE.InstancedBufferAttribute(new Float32Array(metaData), 2);
  geo.setAttribute('iPos', iPosAttr);
  geo.setAttribute('iMeta', iMetaAttr);
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: tex },
      uFog: { value: FOG_DENSITY },
      uFogC: { value: FOG_COLOR },
    },
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 iPos;
      attribute vec2 iMeta;
      varying vec2 vUv;
      varying float vTint, vFog, vShade;
      uniform float uFog;
      void main() {
        float h = iPos.w;
        float w = h * 0.58;
        vec4 mv = modelViewMatrix * vec4(iPos.xyz, 1.0);
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 right = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
        vec2 q = position.xy;
        mv.xyz += right * q.x * w + up * q.y * h;
        vUv = vec2((q.x + 0.5 + iMeta.x) / 4.0, q.y);
        vTint = iMeta.y;
        vShade = 0.72 + 0.28 * q.y;
        float d = length(mv.xyz);
        vFog = 1.0 - exp(-uFog * uFog * d * d);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform vec3 uFogC;
      varying vec2 vUv;
      varying float vTint, vFog, vShade;
      void main() {
        vec4 t = texture2D(uTex, vUv);
        if (t.a < 0.3) discard;
        float lum = dot(t.rgb, vec3(0.33));
        vec3 c = t.rgb * (lum > 0.25 ? 1.05 : vTint * vShade * 1.15);
        gl_FragColor = vec4(mix(c, uFogC, vFog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  // 貼地樹影（近似沿太陽反方向拉伸）
  const sq = new THREE.PlaneGeometry(1, 1);
  sq.translate(0, 0.5, 0);
  const sgeo = new THREE.InstancedBufferGeometry();
  sgeo.index = sq.index;
  sgeo.setAttribute('position', sq.getAttribute('position'));
  sgeo.setAttribute('iPos', iPosAttr);
  sgeo.instanceCount = count;

  const sdir = new THREE.Vector2(-SUN_DIR.x, -SUN_DIR.z).normalize();
  const slen = Math.min(2.2, Math.hypot(SUN_DIR.x, SUN_DIR.z) / SUN_DIR.y);
  const smat = new THREE.ShaderMaterial({
    uniforms: {
      uFog: { value: FOG_DENSITY },
      uDir: { value: sdir },
      uLen: { value: slen },
    },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    toneMapped: false,
    vertexShader: `
      attribute vec4 iPos;
      varying vec2 vQ;
      varying float vFog;
      uniform float uFog, uLen;
      uniform vec2 uDir;
      void main() {
        float h = iPos.w;
        vec2 q = position.xy;
        vQ = q;
        vec2 p = iPos.xz + uDir * (q.y - 0.08) * h * uLen + vec2(-uDir.y, uDir.x) * q.x * h * 0.55;
        vec4 mv = modelViewMatrix * vec4(p.x, iPos.y + 0.45, p.y, 1.0);
        float d = length(mv.xyz);
        vFog = exp(-uFog * uFog * d * d);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 vQ;
      varying float vFog;
      void main() {
        float a = smoothstep(0.5, 0.1, abs(vQ.x) * (1.0 + vQ.y * 0.6))
                * smoothstep(1.0, 0.55, vQ.y)
                * smoothstep(0.0, 0.1, vQ.y);
        gl_FragColor = vec4(mix(vec3(1.0), vec3(0.65, 0.73, 0.86), a * vFog * 0.65), 1.0);
      }
    `,
  });
  const shadows = new THREE.Mesh(sgeo, smat);
  shadows.frustumCulled = false;
  shadows.renderOrder = 2;

  return {
    mesh,
    shadows,
    setQuality(q) {
      const hi = q === 'high';
      geo.instanceCount = hi ? count : Math.floor(count * 0.45);
      sgeo.instanceCount = hi ? count : 0;
      shadows.visible = hi;
    },
    dispose() {
      quad.dispose();
      sq.dispose();
      geo.dispose();
      sgeo.dispose();
      mat.dispose();
      smat.dispose();
      tex.dispose();
    },
  };
}

/* ───────────────────────── 2. 出發台與幾何分級路牌 ───────────────────────── */

function createDifficultySign(trail: Exclude<TrailId, 'offpiste'>): THREE.Group {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.7, 10), postMat);
  post.position.y = 1.35;
  post.castShadow = true;
  g.add(post);

  const board = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.06), boardMat);
  board.position.set(0, 2.35, 0);
  board.castShadow = true;
  g.add(board);

  // 純幾何分級圖示：綠圓／藍方／黑菱（前後雙面可見）
  let iconGeo: THREE.BufferGeometry;
  let iconColor: number;
  if (trail === 'green') {
    iconGeo = new THREE.CircleGeometry(0.28, 28);
    iconColor = 0x15803d;
  } else if (trail === 'blue') {
    iconGeo = new THREE.PlaneGeometry(0.5, 0.5);
    iconColor = 0x1d4ed8;
  } else {
    iconGeo = new THREE.PlaneGeometry(0.46, 0.46);
    iconGeo.rotateZ(Math.PI / 4);
    iconColor = 0x0f172a;
  }
  const iconMat = new THREE.MeshStandardMaterial({ color: iconColor, roughness: 0.4 });
  for (const s of [-1, 1]) {
    const icon = new THREE.Mesh(iconGeo, iconMat);
    icon.position.set(0, 2.35, s * 0.036);
    if (s < 0) icon.rotation.y = Math.PI;
    g.add(icon);
  }

  return g;
}

function buildSpawnGates(terrain: TerrainQuery): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5433, roughness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x263240, metalness: 0.75, roughness: 0.35 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });

  for (const sp of terrain.spawns) {
    const s = terrain.sample(sp.x, sp.z);
    const gate = new THREE.Group();
    gate.position.set(sp.x, s.height, sp.z);
    gate.rotation.y = (-sp.headingDeg * Math.PI) / 180;

    // 側邊木質起滑門柱（置於出發點後方與兩側，絕不擋住起滑路線）
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.5, 0.22), woodMat);
      pillar.position.set(side * 2.6, 1.1, -1.6);
      pillar.castShadow = true;
      gate.add(pillar);

      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.28), steelMat);
      bracket.position.set(side * 2.6, 2.25, -1.6);
      gate.add(bracket);
    }

    // 上方橫樑與琥珀色出發條
    const beam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.26, 0.2), steelMat);
    beam.position.set(0, 2.4, -1.6);
    beam.castShadow = true;
    gate.add(beam);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.08, 0.22), amberMat);
    stripe.position.set(0, 2.4, -1.6);
    gate.add(stripe);

    // 旁側幾何難度路牌
    const sign = createDifficultySign(sp.trail);
    sign.position.set(4.1, 0, -0.5);
    gate.add(sign);

    group.add(gate);
  }

  return group;
}

/* ───────────────────────── 3. 雪道邊界標竿與陡彎橘色 B-Net 防撞網 ───────────────────────── */

function buildTrailMarkersAndNets(terrain: TerrainQuery): THREE.Group {
  const group = new THREE.Group();
  const trails = getTrailPaths();

  // 收集標竿位置（每 30m 沿三條雪道兩側）
  const poleMatrices: THREE.Matrix4[] = [];
  const tipColors: THREE.Color[] = [];
  const dummy = new THREE.Object3D();

  const colorMap: Record<Exclude<TrailId, 'offpiste'>, number> = {
    green: 0x16a34a,
    blue: 0x2563eb,
    black: 0xf97316,
  };

  for (const tr of terrain.polylines ?? []) {
    let distance = 12;
    for (let i = 1; i < tr.points.length; i++) {
      const a = tr.points[i-1], b = tr.points[i];
      const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz);
      for (; distance < length; distance += 26) {
        for (const side of [-1,1]) {
          const offset = side*(tr.halfWidthM+1);
          const x = a.x+(dx*distance+dz*offset)/length;
          const z = a.z+(dz*distance-dx*offset)/length;
          const sample = terrain.sample(x,z);
          if (sample.trail !== 'offpiste') continue;
          poleMatrices.push(new THREE.Matrix4().makeTranslation(x,sample.height,z));
          tipColors.push(new THREE.Color(tr.trail==='black'?0x101625:colorMap[tr.trail]));
        }
      }
      distance -= length;
    }
  }
  if (!terrain.polylines) for (const tr of trails) {
    const col = new THREE.Color(colorMap[tr.id]);
    for (let z = tr.zStart + 18; z <= tr.zEnd - 15; z += 30) {
      const cx = tr.centerAtZ(z);
      const hw = tr.halfWidthAtZ(z);
      for (const side of [-1, 1]) {
        const px = cx + side * (hw + 0.8);
        const s = terrain.sample(px, z);
        dummy.position.set(px, s.height, z);
        dummy.rotation.set(0, 0, side * 0.04);
        dummy.updateMatrix();
        poleMatrices.push(dummy.matrix.clone());
        tipColors.push(col);
      }
    }
  }

  const poleGeo = new THREE.CylinderGeometry(0.032, 0.038, 1.85, 7);
  poleGeo.translate(0, 0.92, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, poleMatrices.length);

  const tipGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.45, 7);
  tipGeo.translate(0, 1.95, 0);
  const tipMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
  const tipMesh = new THREE.InstancedMesh(tipGeo, tipMat, poleMatrices.length);

  for (let i = 0; i < poleMatrices.length; i++) {
    poleMesh.setMatrixAt(i, poleMatrices[i]);
    tipMesh.setMatrixAt(i, poleMatrices[i]);
    tipMesh.setColorAt(i, tipColors[i]);
  }
  poleMesh.instanceMatrix.needsUpdate = true;
  tipMesh.instanceMatrix.needsUpdate = true;
  if (tipMesh.instanceColor) tipMesh.instanceColor.needsUpdate = true;
  group.add(poleMesh, tipMesh);

  // 陡彎外側橘色 B-Net 安全網（黑線 S 彎兩處 + 藍線主彎兩處）
  const netTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = '#f97316';
    g.lineWidth = 4;
    for (let i = 0; i <= 64; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 64);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(64, i);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    alphaTest: 0.2,
    side: THREE.DoubleSide,
    roughness: 0.7,
  });
  const netPostMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });

  const addNetRun = (
    centerFn: (z: number) => number,
    hwFn: (z: number) => number,
    side: -1 | 1,
    z0: number,
    z1: number,
  ) => {
    const steps = Math.max(4, Math.round((z1 - z0) / 8));
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      const z = z0 + ((z1 - z0) * i) / steps;
      const x = centerFn(z) + side * (hwFn(z) + 2.4);
      pts.push(new THREE.Vector3(x, terrain.sample(x, z).height, z));
    }

    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const netH = 1.65;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      pos.push(p.x, p.y, p.z, p.x, p.y + netH, p.z);
      uvs.push(i * 2.5, 0, i * 2.5, 1.2);
      if (i < pts.length - 1) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, netH + 0.15, 6), netPostMat);
      post.position.set(p.x, p.y + (netH + 0.15) * 0.5, p.z);
      group.add(post);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, netMat));
  };

  if (terrain.polylines) return group.add(buildSafetyNet(terrain, netMat, netPostMat));

  const blackTr = trails.find((t) => t.id === 'black')!;
  const blueTr = trails.find((t) => t.id === 'blue')!;
  addNetRun(blackTr.centerAtZ, blackTr.halfWidthAtZ, 1, 90, 210);
  addNetRun(blackTr.centerAtZ, blackTr.halfWidthAtZ, -1, 290, 410);
  addNetRun(blueTr.centerAtZ, blueTr.halfWidthAtZ, -1, 320, 460);
  addNetRun(blueTr.centerAtZ, blueTr.halfWidthAtZ, 1, 700, 840);

  return group;
}

/* ───────────────────────── 4. 雙段動態登山纜車（塔柱＋鋼纜＋移動吊椅） ───────────────────────── */

interface LiftChair {
  mesh: THREE.Group;
  u: number; // 0..1 沿循環線位置
  dir: 1 | -1; // 1 = 上山, -1 = 下山
}

interface LiftLine {
  group: THREE.Group;
  update(dt: number): void;
}

function buildChairliftLine(
  terrain: TerrainQuery,
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  towerCount: number,
  chairCount: number,
  gondola = false,
): LiftLine {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x0f2137, roughness: 0.55 });
  const barMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
  const cableMat = new THREE.LineBasicMaterial({ color: 0x1e293b });

  const dx = endX - startX;
  const dz = endZ - startZ;
  const horizLen = Math.hypot(dx, dz);
  // 垂直於纜車線的橫向單位向量（用於上下行雙軌間距）
  const perpX = -dz / horizLen;
  const perpZ = dx / horizLen;
  const halfTrack = 2.1;

  // 纜車塔柱與高度取樣點
  const towerPts: THREE.Vector3[] = [];
  for (let i = 0; i <= towerCount; i++) {
    const u = i / towerCount;
    const x = startX + dx * u;
    const z = startZ + dz * u;
    const groundY = terrain.sample(x, z).height;
    const towerH = i === 0 || i === towerCount ? 9.5 : 12.5;
    towerPts.push(new THREE.Vector3(x, groundY + towerH, z));

    // 塔柱本體
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, towerH, 10), steelMat);
    pole.position.set(x, groundY + towerH * 0.5, z);
    pole.castShadow = true;
    group.add(pole);

    // 頂部橫擔
    const arm = new THREE.Mesh(new THREE.BoxGeometry(halfTrack * 2 + 1.2, 0.35, 0.42), steelMat);
    arm.position.set(x, groundY + towerH, z);
    arm.rotation.y = Math.atan2(dx, dz);
    group.add(arm);

    // 兩端滑輪組
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 12), darkMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.rotation.y = Math.atan2(dx, dz);
      wheel.position.set(
        x + perpX * side * halfTrack,
        groundY + towerH - 0.18,
        z + perpZ * side * halfTrack,
      );
      group.add(wheel);
    }
  }

  // 兩條連續鋼纜（上行側 +1、下行側 -1）
  const cablePointAt = (u: number, side: 1 | -1, out: THREE.Vector3): THREE.Vector3 => {
    const segF = Math.max(0, Math.min(towerCount - 1e-4, u * towerCount));
    const i = Math.floor(segF);
    const f = segF - i;
    const a = towerPts[i];
    const b = towerPts[i + 1];
    // 加上輕微懸鏈線下垂
    const sag = 1.15 * 4 * f * (1 - f);
    out.set(
      a.x + (b.x - a.x) * f + perpX * side * halfTrack,
      a.y + (b.y - a.y) * f - sag - 0.25,
      a.z + (b.z - a.z) * f + perpZ * side * halfTrack,
    );
    return out;
  };

  for (const side of [-1, 1] as const) {
    const pts: THREE.Vector3[] = [];
    const samples = towerCount * 6;
    for (let i = 0; i <= samples; i++) {
      pts.push(cablePointAt(i / samples, side, new THREE.Vector3()));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    group.add(new THREE.Line(geo, cableMat));
  }

  // 吊椅模型
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xd94522, roughness: 0.36 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x203954, roughness: 0.14, metalness: 0.48 });
  const makeChair = (): THREE.Group => {
    const c = new THREE.Group();
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6), darkMat);
    hanger.position.y = -1.15;
    c.add(hanger);

    if (gondola) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.92, 1.85), cabinMat);
      const windows = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.16, 1.8), windowMat);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.14, 1.98), steelMat);
      body.position.y = -3;
      windows.position.y = -1.96;
      roof.position.y = -1.31;
      c.add(body, windows, roof);
      return c;
    }
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.55), seatMat);
    bench.position.set(0, -2.3, 0);
    c.add(bench);

    const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 0.1), seatMat);
    back.position.set(0, -1.98, -0.25);
    c.add(back);

    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.05, 0.05), barMat);
    bar.position.set(0, -1.85, 0.28);
    c.add(bar);

    return c;
  };

  const chairs: LiftChair[] = [];
  const yawUp = Math.atan2(dx, dz);
  const yawDown = yawUp + Math.PI;
  const tmpPos = new THREE.Vector3();

  for (let i = 0; i < chairCount; i++) {
    for (const dir of [1, -1] as const) {
      const mesh = makeChair();
      mesh.rotation.y = dir === 1 ? yawUp : yawDown;
      group.add(mesh);
      const u = (i + (dir === 1 ? 0 : 0.5)) / chairCount;
      cablePointAt(u, dir, tmpPos);
      mesh.position.copy(tmpPos);
      chairs.push({ mesh, u, dir });
    }
  }

  const speedU = 3.2 / horizLen; // 約 3.2 m/s 穩定運行

  return {
    group,
    update(dt: number) {
      for (let i = 0; i < chairs.length; i++) {
        const ch = chairs[i];
        ch.u += ch.dir * speedU * dt;
        if (ch.u > 1) ch.u -= 1;
        else if (ch.u < 0) ch.u += 1;
        cablePointAt(ch.u, ch.dir, ch.mesh.position);
      }
    },
  };
}

/* ───────────────────────── 5. 山腳原木木屋與終點拱門 ───────────────────────── */

function buildBaseLodgeAndArch(terrain: TerrainQuery): THREE.Group {
  const group = new THREE.Group();

  // 1) 終點拱門（z = 1155，橫跨山腳緩衝廣場）
  const archZ = 1155;
  const archSpan = 26;
  const archH = 7.2;
  const leftY = terrain.sample(-archSpan / 2, archZ).height;
  const rightY = terrain.sample(archSpan / 2, archZ).height;
  const archBaseY = Math.min(leftY, rightY);

  const archPostMat = new THREE.MeshStandardMaterial({ color: 0x0f2137, roughness: 0.45, metalness: 0.35 });
  const bannerMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.5 });

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.9, archH + 1.2, 0.9), archPostMat);
    leg.position.set(side * (archSpan / 2), archBaseY + archH * 0.5 - 0.3, archZ);
    leg.castShadow = true;
    group.add(leg);
  }
  const topBanner = new THREE.Mesh(new THREE.BoxGeometry(archSpan + 1.8, 1.35, 0.65), archPostMat);
  topBanner.position.set(0, archBaseY + archH, archZ);
  topBanner.castShadow = true;
  group.add(topBanner);

  const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(archSpan + 1.9, 0.28, 0.7), bannerMat);
  accentStrip.position.set(0, archBaseY + archH - 0.42, archZ);
  group.add(accentStrip);

  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(archSpan + 1.9, 0.14, 0.7), trimMat);
  topTrim.position.set(0, archBaseY + archH + 0.52, archZ);
  group.add(topTrim);

  // 2) 阿爾卑斯山腳原木木屋 Base Lodge（z = 1208，面朝 -Z 迎接下山滑雪者）
  const lodgeX = 0;
  const lodgeZ = 1208;
  const lodgeY = terrain.sample(lodgeX, lodgeZ).height;
  const lodge = new THREE.Group();
  lodge.position.set(lodgeX, lodgeY - 0.4, lodgeZ);

  const timberMat = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.85 });
  const darkTimberMat = new THREE.MeshStandardMaterial({ color: 0x432a18, roughness: 0.85 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.92 });
  const snowRoofMat = new THREE.MeshStandardMaterial({ color: 0xeef4fb, roughness: 0.72 });
  const warmWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffd584,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  // 石砌基座與露台
  const base = new THREE.Mesh(new THREE.BoxGeometry(30, 2.2, 16), stoneMat);
  base.position.set(0, 1.1, 0);
  base.castShadow = base.receiveShadow = true;
  lodge.add(base);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(32, 0.4, 7), darkTimberMat);
  deck.position.set(0, 1.2, -10.5);
  deck.receiveShadow = true;
  lodge.add(deck);

  // 原木主體
  const body = new THREE.Mesh(new THREE.BoxGeometry(27, 6.2, 14), timberMat);
  body.position.set(0, 5.2, 0);
  body.castShadow = body.receiveShadow = true;
  lodge.add(body);

  // 雙坡積雪大屋頂（兩片厚斜板）
  for (const side of [-1, 1]) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(31.5, 0.75, 11.4), snowRoofMat);
    roof.position.set(0, 10.6, side * 4.5);
    roof.rotation.x = side * 0.44;
    roof.castShadow = roof.receiveShadow = true;
    lodge.add(roof);

    const eave = new THREE.Mesh(new THREE.BoxGeometry(31.6, 0.35, 11.2), darkTimberMat);
    eave.position.set(0, 10.22, side * 4.5);
    eave.rotation.x = side * 0.44;
    lodge.add(eave);
  }

  // 山牆三角填補（左右兩端）
  const gableGeo = new THREE.ConeGeometry(7.2, 4.5, 4);
  gableGeo.rotateY(Math.PI / 4);
  gableGeo.scale(1.9, 1, 1.0);
  const gable = new THREE.Mesh(gableGeo, timberMat);
  gable.position.set(0, 10.2, 0);
  lodge.add(gable);

  // 暖光大窗戶（面向雪道 -Z）
  for (let i = -3; i <= 3; i++) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.6), warmWindowMat);
    win.position.set(i * 3.5, 5.2, -7.05);
    win.rotation.y = Math.PI;
    lodge.add(win);
  }

  // 石煙囪
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.8, 13.5, 1.8), stoneMat);
  chimney.position.set(9.5, 7.8, 3.2);
  chimney.castShadow = true;
  lodge.add(chimney);

  group.add(lodge);
  return group;
}

/* ───────────────────────── 6. 公開工廠 ───────────────────────── */

export function createResortProps(terrain: TerrainQuery): ResortProps {
  const group = new THREE.Group();
  group.name = 'resort-props';

  const forest = buildForest(terrain);
  group.add(forest.shadows, forest.mesh);

  const gates = buildSpawnGates(terrain);
  group.add(gates);

  const markersAndNets = buildTrailMarkersAndNets(terrain);
  group.add(markersAndNets);

  // 雙段纜車：西側「山腳→半山藍線高速纜車」＋中東側「半山→山頂銀峰纜車」（避開出發台視線）
  const lifts = terrain.lifts?.map(({base, top, code}) => {
    const length = Math.hypot(top.x-base.x,top.z-base.z);
    return buildChairliftLine(terrain,base.x,base.z,top.x,top.z,Math.ceil(length/65),Math.ceil(length/78),code === 'A');
  }) ?? [
    buildChairliftLine(terrain, -54, 1135, -104, 225, 10, 16),
    buildChairliftLine(terrain, 44, 540, 40, 18, 7, 11),
  ];
  for (const lift of lifts) group.add(lift.group);
  if (!terrain.polylines) group.add(buildBaseLodgeAndArch(terrain));

  return {
    group,
    update(dt: number) {
      for (const lift of lifts) lift.update(dt);
    },
    setQuality(q: 'high' | 'low') {
      forest.setQuality(q);
    },
    dispose() {
      forest.dispose();
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) m.map?.dispose();
            m.dispose();
          }
          if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
        }
      });
    },
  };
}
