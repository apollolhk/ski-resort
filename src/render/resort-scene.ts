/**
 * 3D 雪場主渲染場景（ResortScene）：
 * - 真實三維高度場雪地網格（壓雪道 Corduroy 紋理、舊雪痕、近距雪晶微閃、道外粉雪質感）
 * - 天空盒＋環境貼圖＋4 層遠方阿爾卑斯連峰
 * - 滑雪者依坡面法線正交基底（SPEC §5.1）精準貼合 3D 地形
 * - 環形緩衝無限雪痕絲帶（左右雙板各 2,400 節點，支援刻滑窄切痕與橫滑寬刷痕，重播時暫停寫入）
 * - 世界座標雪霧與飛濺雪粒（Hockey Stop／大滑移角時劇烈噴雪）
 * - 7 種鏡頭預設（chase / action / pov / side / boot / top / orbit），POV 自動隱藏頭部
 * - 高畫質後製（SSAO + DOF + Vignette）與低畫質降級切換
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  edgeContact,
  type BodyPose,
  type CameraPreset,
  type SkierPhysicsState,
  type TerrainQuery,
  type V3,
  type WorldOverlay,
} from '../core/types';
import { createFigure } from './figure';
import { createBoot, createSki, SOLE_Y } from './ski-model';
import { createResortProps } from '../world/props';

export type SceneQuality = 'high' | 'low';
export type HighlightPart = 'foot' | 'ankle' | 'knee' | 'hip' | 'upper' | 'ski' | null;

export interface ResortScene {
  update(state: SkierPhysicsState, pose: BodyPose, dt: number, opts?: { replay?: boolean }): void;
  render(): void;
  setCamera(preset: CameraPreset): void;
  getCamera(): CameraPreset;
  setXray(on: boolean): void;
  getXray(): boolean;
  setComGuide(on: boolean): void;
  getComGuide(): boolean;
  setCameraDragEnabled(enabled: boolean): void;
  getWorldRoot(): THREE.Group;
  setQuality(q: SceneQuality): void;
  setHighlight(part: HighlightPart): void;
  clearTracks(): void;
  addOverlay(overlay: WorldOverlay): void;
  resize(): void;
  dispose(): void;
  readonly stats: { triangles: number; calls: number };
}

const RAD = Math.PI / 180;
const SUN_DIR = new THREE.Vector3(-0.86, 0.4, 0.16).normalize();
const FOG_COLOR = new THREE.Color().setRGB(0.66, 0.76, 0.88);
const FOG_DENSITY = 0.0014;
const RING_CAP = 2400;

const toT = (p: V3, out = new THREE.Vector3()): THREE.Vector3 => out.set(-p[0], p[1], p[2]);

function cvs(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/* ───────────────────────── 1. 程序化雜訊與貼圖（移植自 v2） ───────────────────────── */

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function tileNoise(size: number, cell: number, seed: number): Float32Array {
  const n = Math.ceil(size / cell);
  const r = rng(seed);
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = x / cell;
      const fy = y / cell;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const a = g[(y0 % n) * n + (x0 % n)];
      const b = g[(y0 % n) * n + ((x0 + 1) % n)];
      const c = g[((y0 + 1) % n) * n + (x0 % n)];
      const d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
      out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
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

function ridged(x: number, y: number, oct: number): number {
  let s = 0;
  let a = 0.5;
  let f = 1;
  let w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(vnoise(x * f, y * f) * 2 - 1);
    n *= n * w;
    s += n * a;
    w = Math.min(1, n * 2);
    a *= 0.5;
    f *= 2.03;
  }
  return s;
}

function detailTexture(): THREE.DataTexture {
  const S = 512;
  const oct = (
    [
      [64, 0.3],
      [32, 0.24],
      [16, 0.2],
      [8, 0.14],
      [4, 0.08],
      [2, 0.04],
    ] as const
  ).map(([c, w], i) => ({ n: tileNoise(S, c, 3 + i * 7), w }));
  const lo = tileNoise(S, 128, 91);
  const lo2 = tileNoise(S, 32, 17);
  const h = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    let v = 0;
    for (const o of oct) v += o.n[i] * o.w;
    h[i] = v;
  }
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const gx = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)];
      const gy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
      d[i * 4] = Math.max(0, Math.min(255, 128 + gx * 900));
      d[i * 4 + 1] = Math.max(0, Math.min(255, 128 + gy * 900));
      d[i * 4 + 2] = h[i] * 255;
      d[i * 4 + 3] = (lo[i] * 0.7 + lo2[i] * 0.3) * 255;
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function oldTrailsTexture(): THREE.DataTexture {
  const S = 512;
  const c = cvs(S, S);
  const g = c.getContext('2d')!;
  const r = rng(1234);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  for (let k = 0; k < 24; k++) {
    const x0 = r() * S;
    const w = 22 + r() * 75;
    const per = 90 + r() * 180;
    const ph = r() * 6.28;
    const width = 1 + r() * 2;
    const skid = r() < 0.25;
    for (const off of [-S, 0, S]) {
      g.beginPath();
      for (let y = -16; y <= S + 16; y += 6) {
        const x = x0 + off + Math.sin((y / per) * 6.283 + ph) * w;
        if (y < -10) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokeStyle = skid ? 'rgba(150,150,150,.3)' : 'rgba(70,70,70,.6)';
      g.lineWidth = skid ? 7 + r() * 10 : width;
      g.stroke();
      if (!skid) {
        g.strokeStyle = 'rgba(175,175,175,.25)';
        g.lineWidth = width * 2.5;
        g.stroke();
      }
    }
  }
  const p = g.getImageData(0, 0, S, S).data;
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const at = (a: number, b: number) => p[(((b + S) % S) * S + ((a + S) % S)) * 4];
      const gx = at(x + 1, y) - at(x - 1, y);
      const gy = at(x, y + 1) - at(x, y - 1);
      d[i * 4] = 128 + Math.max(-127, Math.min(127, gx * 1.1));
      d[i * 4 + 1] = 128 + Math.max(-127, Math.min(127, gy * 1.1));
      d[i * 4 + 2] = p[i * 4];
      d[i * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function blobTexture(): THREE.CanvasTexture {
  const c = cvs(128, 128);
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,.62)');
  gr.addColorStop(0.55, 'rgba(255,255,255,.18)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function puffTexture(): THREE.CanvasTexture {
  const S = 128;
  const n = [tileNoise(S, 32, 3), tileNoise(S, 16, 5), tileNoise(S, 8, 9)];
  const c = cvs(S, S);
  const g = c.getContext('2d')!;
  const d = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      const r = Math.hypot(dx, dy);
      const noise = n[0][i] * 0.55 + n[1][i] * 0.3 + n[2][i] * 0.15;
      const a = Math.max(0, 1 - r * (1.0 + (0.75 - noise) * 0.9));
      d.data[i * 4] = Math.min(255, Math.pow(a, 1.2) * 330);
      d.data[i * 4 + 1] = Math.round((0.5 + 0.5 * -dy) * 255);
      d.data[i * 4 + 2] = noise * 255;
      d.data[i * 4 + 3] = 255;
    }
  }
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}

/* ───────────────────────── 2. 天空與 4 層遠山 ───────────────────────── */

const SKY_GLSL = `
vec3 skyCol(vec3 d, vec3 sun) {
  float h = max(d.y, 0.0);
  vec3 c = mix(vec3(0.66, 0.76, 0.88), vec3(0.26, 0.46, 0.76), 1.0 - exp(-h * 5.2));
  c = mix(c, vec3(0.055, 0.15, 0.40), smoothstep(0.08, 0.95, pow(h, 0.72)));
  float s = max(dot(d, sun), 0.0);
  c += vec3(1.0, 0.84, 0.62) * (pow(s, 5.0) * 0.10 + pow(s, 40.0) * 0.20);
  return c;
}`;

function makeSky(detail: THREE.Texture, forEnv: boolean): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: !forEnv,
    fog: false,
    uniforms: {
      sun: { value: SUN_DIR.clone() },
      uDetail: { value: detail },
      uEnv: { value: forEnv ? 1 : 0 },
    },
    vertexShader:
      'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position.z=gl_Position.w;}',
    fragmentShader: `uniform vec3 sun;uniform sampler2D uDetail;uniform float uEnv;varying vec3 vD;
      ${SKY_GLSL}
      void main(){
        vec3 d = normalize(vD);
        vec3 c = skyCol(d, sun);
        if (uEnv < 0.5) {
          vec2 p = d.xz / (d.y + 0.12);
          float n = texture2D(uDetail, p * 0.06 + vec2(0.1, 0.3)).a * 0.6
                  + texture2D(uDetail, p * vec2(0.21, 0.07)).b * 0.4
                  + texture2D(uDetail, p * vec2(0.5, 0.16)).b * 0.16;
          float cl = smoothstep(0.56, 0.86, n) * smoothstep(0.02, 0.22, d.y);
          c = mix(c, vec3(0.92, 0.94, 0.97), cl * 0.42);
          float s = max(dot(d, sun), 0.0);
          c += vec3(1.0, 0.93, 0.82) * pow(s, 3000.0) * 28.0;
          c = mix(c, vec3(0.66, 0.76, 0.88), smoothstep(0.015, -0.05, d.y));
        } else {
          c = mix(c, vec3(0.62), 0.32);
          c = mix(c, vec3(0.84, 0.86, 0.90), smoothstep(0.02, -0.06, d.y));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
  mesh.scale.setScalar(forEnv ? 500 : 9500);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function makeMountains(detail: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const layers = [
    { R: 1600, h: 120, NA: 360, NR: 14, seed: 4, beta: 0.00014, tree: 1.4 },
    { R: 3100, h: 310, NA: 540, NR: 24, seed: 1, beta: 0.00009, tree: 0.9 },
    { R: 4600, h: 520, NA: 420, NR: 18, seed: 2, beta: 0.00008, tree: 0.4 },
    { R: 6600, h: 780, NA: 320, NR: 14, seed: 3, beta: 0.00007, tree: 0 },
  ];
  for (const L of layers) {
    const { NA, NR } = L;
    const pos: number[] = [];
    const alt: number[] = [];
    const idx: number[] = [];
    const off = L.seed * 31.7;
    const crest = (az: number) => {
      const x = Math.cos(az) * 4.6 + off;
      const y = Math.sin(az) * 4.6 - off;
      return 0.18 + 1.22 * Math.pow(ridged(x, y, 6), 1.25) + 0.08 * vnoise(x * 9, y * 9);
    };
    for (let i = 0; i <= NA; i++) {
      const az = (i / NA) * Math.PI * 2;
      const H = L.h * crest(az);
      for (let j = 0; j <= NR; j++) {
        const t = j / NR;
        const tt = Math.pow(t, 0.8);
        const sx = Math.cos(az) * 13 + off;
        const sy = Math.sin(az) * 13;
        const rg = ridged(sx + t * 2.4, sy - t * 1.7, 6) - 0.42;
        const rough = 0.03 + 0.42 * t * (1 - t * 0.6);
        const y = -520 + (H + 520) * tt + rg * L.h * rough;
        const rad = L.R + (1 - t) * (H + 520) * 1.1 + rg * L.h * 0.5 * (1 - t);
        pos.push(Math.sin(az) * rad, y, Math.cos(az) * rad);
        alt.push(Math.max(0, y) / (L.h * 0.9));
      }
    }
    for (let i = 0; i < NA; i++) {
      for (let j = 0; j < NR; j++) {
        const a = i * (NR + 1) + j;
        const b = a + 1;
        const c = a + NR + 1;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const gm = new THREE.BufferGeometry();
    gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gm.setAttribute('aAlt', new THREE.Float32BufferAttribute(alt, 1));
    gm.setIndex(idx);
    gm.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uDetail: { value: detail },
        sun: { value: SUN_DIR.clone() },
        uBeta: { value: L.beta },
        uTree: { value: L.tree },
      },
      vertexShader:
        'attribute float aAlt;varying vec3 vP,vN;varying float vAlt;void main(){vP=position;vN=normal;vAlt=aAlt;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `uniform sampler2D uDetail;uniform vec3 sun;uniform float uBeta,uTree;varying vec3 vP,vN;varying float vAlt;
        ${SKY_GLSL}
        void main(){
          vec3 d = normalize(vP);
          float dist = length(vP), az = atan(vP.x, vP.z);
          vec3 n = normalize(vN);
          if (dot(n, d) > 0.0) n = -n;
          vec2 uv = vec2(az * dist, vP.y * 1.5) / 1100.0;
          vec4 a = texture2D(uDetail, uv), b = texture2D(uDetail, uv * 3.9 + 0.37), e = texture2D(uDetail, uv * vec2(13.0, 5.0));
          vec3 tx = normalize(cross(vec3(0.0, 1.0, 0.0), n)), ty = cross(n, tx);
          n = normalize(n + tx * ((a.x - 0.5) * 1.6 + (b.x - 0.5) * 1.3 + (e.x - 0.5) * 0.8)
                          + ty * ((a.y - 0.5) * 1.6 + (b.y - 0.5) * 1.3 + (e.y - 0.5) * 0.8));
          float steep = 1.0 - clamp(n.y, 0.0, 1.0);
          float gully = texture2D(uDetail, vec2(az * dist / 620.0, vP.y / 5200.0)).b;
          float gully2 = texture2D(uDetail, vec2(az * dist / 190.0, vP.y / 1700.0)).b;
          float m = (a.b - 0.5) * 0.8 + (b.b - 0.5) * 0.5 + (e.b - 0.5) * 0.3 + (gully - 0.5) * 1.3 + (gully2 - 0.5) * 0.75;
          float snow = smoothstep(0.47, 0.37, steep + m - vAlt * 0.17);
          vec3 rock = mix(vec3(0.075, 0.078, 0.09), vec3(0.20, 0.19, 0.195), clamp(b.b * 1.5 - 0.2, 0.0, 1.0));
          rock = mix(rock, vec3(0.13, 0.11, 0.10), e.a * 0.6);
          vec3 alb = mix(rock, vec3(0.9, 0.93, 0.98), snow);
          float forest = min(1.0, uTree * smoothstep(0.3, 0.16, vAlt + m * 0.22));
          float can = texture2D(uDetail, uv * 23.0).b * 0.55 + texture2D(uDetail, uv * 71.0).b * 0.45;
          float clear = smoothstep(0.56, 0.68, texture2D(uDetail, uv * 6.0).b * 0.7 + b.b * 0.4);
          vec3 fc = mix(vec3(0.018, 0.036, 0.03), vec3(0.05, 0.085, 0.07), smoothstep(0.36, 0.62, can));
          fc = mix(fc, vec3(0.56, 0.62, 0.70), clear * smoothstep(0.3, 0.6, can));
          alb = mix(alb, fc, forest * 0.96);
          float ndl = max(dot(n, sun), 0.0);
          vec3 col = alb * (vec3(1.7, 1.5, 1.28) * ndl + vec3(0.3, 0.4, 0.56) * (0.65 + 0.35 * n.y));
          float tau = 1.0 - exp(-dist * uBeta * (1.25 - 0.45 * clamp(vP.y / 1400.0, 0.0, 1.0)));
          vec3 hz = skyCol(normalize(vec3(d.x, 0.03, d.z)), sun);
          col = mix(col, hz, tau);
          col = mix(col, vec3(0.66, 0.76, 0.88), smoothstep(-160.0, -470.0, vP.y));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(gm, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    g.add(mesh);
  }
  return g;
}

/* ───────────────────────── 3. 高解析 3D 雪場地形網格與壓雪著色器 ───────────────────────── */

function buildTerrainMesh(
  terrain: TerrainQuery,
  detail: THREE.Texture,
  trails: THREE.Texture,
  sunView: { value: THREE.Vector3 },
) {
  const group = new THREE.Group();

  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.74,
    metalness: 0,
    envMapIntensity: 1,
  });

  snowMat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detail };
    sh.uniforms.uTrails = { value: trails };
    sh.uniforms.uSunV = sunView;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aGroomed;
        varying vec2 vSP;
        varying float vGroomed;
        varying vec3 vTx, vTz;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vSP = position.xz;
        vGroomed = aGroomed;
        vTx = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
        vTz = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));`,
      );
    sh.fragmentShader =
      'uniform vec3 uSunV;\n' +
      sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uDetail, uTrails;
          varying vec2 vSP;
          varying float vGroomed;
          varying vec3 vTx, vTz;
          float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
          const mat2 R1=mat2(0.8,0.6,-0.6,0.8), R2=mat2(0.28,0.96,-0.96,0.28), R3=mat2(-0.5,0.87,-0.87,-0.5);`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 sp = vSP;
          float dV = length(vViewPosition);
          vec4 tA = texture2D(uDetail, R1 * sp / 0.83);
          vec4 tB = texture2D(uDetail, R2 * sp / 3.1);
          vec4 tC = texture2D(uDetail, R3 * sp / 13.7);
          vec4 tD = texture2D(uDetail, sp / 61.0);
          // 壓雪紋（Corduroy）：由 vGroomed 調變，壓雪大道清晰呈現條紋、道外呈現自然粉雪
          float lane = sp.x / 4.3 + tC.b * 0.45;
          float laneId = floor(lane);
          float warp = (tD.a - 0.5) * 0.9 + sin(sp.y * 0.05 + laneId * 1.9) * 0.12;
          float cx = (sp.x + warp) * 34.0 + h21(vec2(laneId, 3.0)) * 7.0;
          float fw = length(vec2(dFdx(cx), dFdy(cx)));
          float groomMask = vGroomed * smoothstep(0.32, 0.62, tC.a * 0.55 + tD.b * 0.45 + 0.15);
          float rib = 0.45 + 0.9 * h21(vec2(floor(cx), floor(sp.y * 2.5)));
          float cord = groomMask * (1.0 - smoothstep(0.14, 0.42, fw)) * smoothstep(0.30, 0.62, tB.b * 0.6 + tA.a * 0.5) * rib;
          float seamD = abs(fract(lane) - 0.5) * 2.0;
          float seam = vGroomed * smoothstep(0.985, 1.0, seamD) * (1.0 - smoothstep(0.0, 0.12, fwidth(lane) * 8.0)) * 0.55;
          float wave = sin(cx * 6.2832);
          float macro = tD.a * 0.5 + tC.b * 0.35 + tB.b * 0.15;
          // 壓雪道略亮冷白、道外粉雪略帶藍灰陰影層次，讓雪道邊界自然清楚
          vec3 baseTint = mix(vec3(0.90, 0.935, 0.975), vec3(0.975, 0.985, 1.0), vGroomed);
          diffuseColor.rgb *= baseTint * (0.95 + 0.09 * macro);
          diffuseColor.rgb *= 1.0 - 0.032 * cord * (wave * 0.5 + 0.5) - 0.045 * seam;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec2 g = (tB.xy - 0.5) * 0.34 + (tC.xy - 0.5) * 0.58 + (tD.xy - 0.5) * 0.40;
            g += (tA.xy - 0.5) * 0.5 * (1.0 - smoothstep(3.0, 14.0, dV));
            vec4 tr = texture2D(uTrails, sp / 48.0);
            g += (tr.xy - 0.5) * 0.55 * vGroomed * (1.0 - smoothstep(30.0, 130.0, dV));
            g.x += cos(cx * 6.2832) * 0.11 * cord;
            // 道外粉雪略增細顆粒起伏
            g *= mix(1.25, 1.0, vGroomed);
            normal = normalize(normal - vTx * g.x - vTz * g.y);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec2 cell = floor(sp * 320.0);
            float h = h21(cell), gate = step(0.9925, h);
            vec3 rv = normalize(vec3(h21(cell + 7.1), h21(cell + 3.7) + 0.6, h21(cell + 1.3)) - vec3(0.5, 0.1, 0.5));
            vec3 vd = normalize(vViewPosition);
            vec3 nv = normalize(vTx * rv.x + vTz * rv.z + cross(vTz, vTx) * rv.y);
            float gl = pow(max(dot(normalize(vd + normalize(uSunV)), nv), 0.0), 90.0);
            totalEmissiveRadiance += vec3(1.0, 0.97, 0.92) * gate * gl * 7.0 * smoothstep(16.0, 2.5, dV);
          }`,
        );
  };

  const bounds = terrain.bounds;
  const minX = bounds.minX - 30, maxX = bounds.maxX + 30;
  const classic = terrain.resortId === 'classic';
  const minZ = bounds.minZ - (classic ? 20 : 30), maxZ = bounds.maxZ + (classic ? 40 : 30);
  const NX = classic ? 160 : Math.min(320, Math.ceil((maxX-minX)/3));
  const NZ = classic ? 420 : Math.min(520, Math.ceil((maxZ-minZ)/3));
  const vertCount = (NX + 1) * (NZ + 1);
  const pos = new Float32Array(vertCount * 3);
  const nor = new Float32Array(vertCount * 3);
  const groomed = new Float32Array(vertCount);
  const idx = new Uint32Array(NX * NZ * 6);

  for (let j = 0; j <= NZ; j++) {
    const z = minZ + ((maxZ - minZ) * j) / NZ;
    for (let i = 0; i <= NX; i++) {
      const x = minX + ((maxX - minX) * i) / NX;
      const s = terrain.sample(x, z);
      const v = j * (NX + 1) + i;
      const o = v * 3;
      pos[o] = x;
      pos[o + 1] = s.height;
      pos[o + 2] = z;
      nor[o] = s.normal[0];
      nor[o + 1] = s.normal[1];
      nor[o + 2] = s.normal[2];
      groomed[v] = s.groomed;
    }
  }

  let ptr = 0;
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      const b = a + 1;
      const c = a + NX + 1;
      const d = c + 1;
      idx[ptr++] = a;
      idx[ptr++] = c;
      idx[ptr++] = b;
      idx[ptr++] = b;
      idx[ptr++] = c;
      idx[ptr++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aGroomed', new THREE.BufferAttribute(groomed, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));

  const mainMesh = new THREE.Mesh(geo, snowMat);
  mainMesh.receiveShadow = true;
  group.add(mainMesh);

  // 外圍山麓裙邊（向下平滑延伸至遠方谷霧，避免看到網格邊界）
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0xd8e4f0,
    roughness: 0.85,
    metalness: 0,
  });
  const addSkirt = (x0: number, z0: number, x1: number, z1: number, ox: number, oz: number, segs: number) => {
    const sp: number[] = [];
    const si: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const bx = x0 + (x1 - x0) * u;
      const bz = z0 + (z1 - z0) * u;
      const by = terrain.sample(bx, bz).height;
      sp.push(bx, by, bz);
      sp.push(bx + ox, by - 160, bz + oz);
      if (i < segs) {
        const a = i * 2;
        si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg.setIndex(si);
    sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, skirtMat);
    sm.material.side = THREE.DoubleSide;
    group.add(sm);
  };
  addSkirt(minX, minZ, minX, maxZ, -950, 0, 40);
  addSkirt(maxX, minZ, maxX, maxZ, 950, 0, 40);
  addSkirt(minX, minZ, maxX, minZ, 0, -900, 24);
  addSkirt(minX, maxZ, maxX, maxZ, 0, 1100, 24);

  // Pin visible contact points to the same triangles sent to WebGL. Physics
  // and orientation still use the continuous DEM and its analytic gradient.
  function surfaceY(x: number, z: number, height: number) {
    if (!terrain.polylines) return height;
    const u = (x-minX)*NX/(maxX-minX), v = (z-minZ)*NZ/(maxZ-minZ);
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= NX || j >= NZ) return height;
    const a = 3*(j*(NX+1)+i)+1, c = a+3*(NX+1);
    const fu = u-i, fv = v-j;
    return fu+fv <= 1
      ? pos[a]*(1-fu-fv)+pos[a+3]*fu+pos[c]*fv
      : pos[c+3]*(fu+fv-1)+pos[c]*(1-fu)+pos[a+3]*(1-fv);
  }
  return {group, surfaceY};
}

/* ───────────────────────── 4. 後製管線（SSAO + DOF + Vignette） ───────────────────────── */

function makePost() {
  const shared = {
    tColor: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    tAO: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.1 },
    uFar: { value: 14000 },
    uProjInv: { value: new THREE.Matrix4() },
    uProjScale: { value: 1 },
    uFocus: { value: 5 },
    uAO: { value: 1 },
    uDof: { value: 1 },
    uVig: { value: 1 },
    uSeed: { value: 0 },
  };

  const aoMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: shared,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `precision highp float;
      uniform sampler2D tDepth;uniform vec2 uRes;uniform float uNear,uFar,uProjScale;uniform mat4 uProjInv;varying vec2 vUv;
      vec3 vpos(vec2 uv){float z=texture2D(tDepth,uv).x;vec4 c=uProjInv*vec4(uv*2.0-1.0,z*2.0-1.0,1.0);return c.xyz/c.w;}
      void main(){
        vec3 P = vpos(vUv);
        if (-P.z > 45.0) { gl_FragColor = vec4(1.0); return; }
        vec2 px = 1.0 / uRes;
        vec3 l = vpos(vUv - vec2(px.x, 0.0)), r = vpos(vUv + vec2(px.x, 0.0));
        vec3 b = vpos(vUv - vec2(0.0, px.y)), t = vpos(vUv + vec2(0.0, px.y));
        vec3 dx = abs(l.z - P.z) < abs(r.z - P.z) ? P - l : r - P;
        vec3 dy = abs(b.z - P.z) < abs(t.z - P.z) ? P - b : t - P;
        vec3 n = normalize(cross(dx, dy));
        vec2 ip = mod(floor(gl_FragCoord.xy), 4.0);
        float a0 = (ip.x + 4.0 * ip.y) / 16.0 * 6.2832;
        float R = 0.32, rp = clamp(R * uProjScale / -P.z, 3.0, 90.0), sum = 0.0;
        for (int i = 0; i < 10; i++) {
          float f = (float(i) + 0.5) / 10.0, a = a0 + float(i) * 2.399963;
          vec3 S = vpos(vUv + vec2(cos(a), sin(a)) * sqrt(f) * rp * px) - P;
          float d = length(S) + 1e-4;
          sum += max(dot(n, S) / d - 0.1, 0.0) * smoothstep(R * 1.6, R * 0.25, d);
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - sum / 10.0 * 2.2, 0.0, 1.0)), 1.0);
      }`,
  });

  const mat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: shared,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
    fragmentShader: `precision highp float;
      uniform sampler2D tColor,tDepth,tAO;uniform vec2 uRes;uniform float uNear,uFar,uFocus,uAO,uDof,uVig,uSeed;varying vec2 vUv;
      float rnd(vec2 p){return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715))));}
      float dist(float z){return uNear*uFar/(uFar-z*(uFar-uNear));}
      void main(){
        float z = texture2D(tDepth, vUv).x, d = dist(z);
        vec3 col = texture2D(tColor, vUv).rgb;
        if (uDof > 0.5) {
          float coc = clamp(abs(d - uFocus) / max(d, 0.1) * (1.0 + 0.22 * uFocus / 6.0), 0.0, 1.0);
          float R = coc * uRes.y * 0.0024;
          if (R > 0.4) {
            vec3 acc = col; float w = 1.0, a0 = rnd(gl_FragCoord.xy + 7.0) * 6.283;
            for (int i = 0; i < 10; i++) {
              float f = (float(i) + 0.5) / 10.0, a = a0 + float(i) * 2.399963;
              vec2 o = vec2(cos(a), sin(a)) * sqrt(f) * R / uRes;
              float zs = texture2D(tDepth, vUv + o).x, ds = dist(zs);
              float k = ds < d - 0.4 ? smoothstep(0.0, 0.6, abs(ds - uFocus) / max(ds, 0.1) * 3.0) : 1.0;
              acc += texture2D(tColor, vUv + o).rgb * k; w += k;
            }
            col = acc / w;
          }
        }
        if (uAO > 0.5 && d < 45.0) {
          float o = 0.0, w = 0.0;
          for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
            vec2 uv2 = vUv + (vec2(float(i), float(j)) - 1.5) * 2.0 / uRes;
            float k = 1.0 / (1.0 + abs(dist(texture2D(tDepth, uv2).x) - d) * 14.0);
            o += texture2D(tAO, uv2).r * k; w += k;
          }
          col *= mix(1.0, o / w, smoothstep(45.0, 18.0, d));
        }
        if (uVig > 0.5) {
          vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.72;
          col *= 1.0 - 0.36 * smoothstep(0.14, 0.76, dot(q, q));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (rnd(gl_FragCoord.xy + uSeed) - 0.5) / 255.0;
      }`,
  });

  const fsq = (m: THREE.Material) => {
    const s = new THREE.Scene();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    q.frustumCulled = false;
    s.add(q);
    return s;
  };
  return { mat, aoMat, scene: fsq(mat), aoScene: fsq(aoMat), cam: new THREE.Camera() };
}

/* ───────────────────────── 5. 環形緩衝無限雪痕（每板 2,400 節點） ───────────────────────── */

interface RingTrack {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  pos: Float32Array;
  aT: Float32Array;
  head: number;
  count: number;
  hasPrev: boolean;
  prevX: number;
  prevY: number;
  prevZ: number;
  clear(): void;
  append(
    wx: number,
    wy: number,
    wz: number,
    nx: number,
    ny: number,
    nz: number,
    skidAmt: number,
    width: number,
    strength: number,
  ): void;
}

function createRingTrack(trackMat: THREE.ShaderMaterial): RingTrack {
  const pos = new Float32Array(RING_CAP * 3 * 3);
  const aT = new Float32Array(RING_CAP * 3 * 3);
  const idx = new Uint32Array(RING_CAP * 12);

  // 環形拓撲：每格 i 連到 (i + 1) % RING_CAP；斷裂處透過 aT.z = 0 + fragment discard 隱藏
  let p = 0;
  for (let i = 0; i < RING_CAP; i++) {
    const next = (i + 1) % RING_CAP;
    for (let c = 0; c < 2; c++) {
      const a0 = i * 3 + c;
      const b0 = a0 + 1;
      const d = next * 3 + c;
      const e = d + 1;
      idx[p++] = a0;
      idx[p++] = d;
      idx[p++] = b0;
      idx[p++] = b0;
      idx[p++] = d;
      idx[p++] = e;
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const atAttr = new THREE.BufferAttribute(aT, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aT', atAttr);
  geo.setIndex(new THREE.BufferAttribute(idx, 1));

  const mesh = new THREE.Mesh(geo, trackMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  const track: RingTrack = {
    mesh,
    geo,
    pos,
    aT,
    head: 0,
    count: 0,
    hasPrev: false,
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    clear() {
      this.head = 0;
      this.count = 0;
      this.hasPrev = false;
      aT.fill(0);
      atAttr.needsUpdate = true;
    },
    append(wx, wy, wz, nx, ny, nz, skidAmt, width, strength) {
      if (this.hasPrev) {
        const dx = wx - this.prevX;
        const dy = wy - this.prevY;
        const dz = wz - this.prevZ;
        const dist = Math.hypot(dx, dy, dz);
        // 傳送／換點距離過大：插入強度為 0 的斷裂點，不拉出跨越雪場的長條
        if (dist > 4.5) {
          this.hasPrev = false;
          const breakIdx = this.head;
          for (let c = 0; c < 3; c++) {
            const o = (breakIdx * 3 + c) * 3;
            pos[o] = wx;
            pos[o + 1] = wy;
            pos[o + 2] = wz;
            aT[o] = c - 1;
            aT[o + 1] = 0;
            aT[o + 2] = 0;
          }
          this.head = (this.head + 1) % RING_CAP;
          this.prevX = wx;
          this.prevY = wy;
          this.prevZ = wz;
          this.hasPrev = true;
          posAttr.needsUpdate = true;
          atAttr.needsUpdate = true;
          return;
        }
        // 移動未達 0.20m 不重複寫入，拉長軌跡留存距離（可留存 >480m）
        if (dist < 0.2) return;

        // 切線方向 T 與坡面側向 P = normalize(N × T)
        const tx = dx / dist;
        const ty = dy / dist;
        const tz = dz / dist;
        let px = ny * tz - nz * ty;
        let py = nz * tx - nx * tz;
        let pz = nx * ty - ny * tx;
        const pl = Math.hypot(px, py, pz) || 1;
        px /= pl;
        py /= pl;
        pz /= pl;

        const cur = this.head;
        for (let c = 0; c < 3; c++) {
          const k = c - 1;
          const o = (cur * 3 + c) * 3;
          const off = k * width * 0.5;
          pos[o] = wx + px * off;
          pos[o + 1] = wy + py * off;
          pos[o + 2] = wz + pz * off;
          aT[o] = k;
          aT[o + 1] = skidAmt;
          aT[o + 2] = strength;
        }

        // 清空環形接縫的下一個最舊節點，避免尾端連回起點
        const seam = (cur + 1) % RING_CAP;
        for (let c = 0; c < 3; c++) {
          aT[(seam * 3 + c) * 3 + 2] = 0;
        }

        this.head = seam;
        if (this.count < RING_CAP) this.count++;
        this.prevX = wx;
        this.prevY = wy;
        this.prevZ = wz;
        posAttr.needsUpdate = true;
        atAttr.needsUpdate = true;
      } else {
        // 第一個起始點
        const cur = this.head;
        for (let c = 0; c < 3; c++) {
          const o = (cur * 3 + c) * 3;
          pos[o] = wx;
          pos[o + 1] = wy;
          pos[o + 2] = wz;
          aT[o] = c - 1;
          aT[o + 1] = skidAmt;
          aT[o + 2] = 0;
        }
        this.head = (cur + 1) % RING_CAP;
        this.prevX = wx;
        this.prevY = wy;
        this.prevZ = wz;
        this.hasPrev = true;
        posAttr.needsUpdate = true;
        atAttr.needsUpdate = true;
      }
    },
  };

  return track;
}

/* ───────────────────────── 6. 主場景工廠 createResortScene ───────────────────────── */

export function createResortScene(canvas: HTMLCanvasElement, terrain: TerrainQuery): ResortScene {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG_COLOR.getHex(THREE.LinearSRGBColorSpace), FOG_DENSITY);
  scene.fog.color.copy(FOG_COLOR);

  const detail = detailTexture();
  const oldTrails = oldTrailsTexture();
  const sunView = { value: new THREE.Vector3() };

  // 天空與環境光
  const sky = makeSky(detail, false);
  scene.add(sky);
  let environment: THREE.WebGLRenderTarget;
  {
    const pm = new THREE.PMREMGenerator(renderer);
    const es = new THREE.Scene();
    const s2 = makeSky(detail, true);
    es.add(s2);
    environment = pm.fromScene(es, 0, 1, 1000);
    scene.environment = environment.texture;
    s2.geometry.dispose();
    (s2.material as THREE.Material).dispose();
    scene.environmentIntensity = 0.85;
    pm.dispose();
  }

  const camera = new THREE.PerspectiveCamera(42, 1, 0.08, 15000);
  const sun = new THREE.DirectionalLight(0xfff1de, 4.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -8;
  sc.right = 8;
  sc.top = 8;
  sc.bottom = -8;
  sc.near = 1;
  sc.far = 65;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0xdce6f2, 0.45);
  scene.add(hemi);

  const mountains = makeMountains(detail);
  scene.add(mountains);

  // 3D 雪場地形與 Props（針葉林、纜車、木屋、出發台、標竿、防撞網）
  const terrainMesh = buildTerrainMesh(terrain, detail, oldTrails, sunView);
  scene.add(terrainMesh.group);

  const props = createResortProps(terrain);
  scene.add(props.group);

  // 滑雪者（世界座標中依 SPEC §5.1 正交右手基底對齊坡面）
  const skier = new THREE.Group();
  skier.name = 'skier';
  scene.add(skier);

  const figure = createFigure(terrain.resortId === 'naeba');
  skier.add(figure.object);

  const skis = { left: createSki('left'), right: createSki('right') };
  const boots = { left: createBoot('left'), right: createBoot('right') };
  for (const s of ['left', 'right'] as const) {
    skier.add(skis[s]);
    boots[s].object.position.set(0, SOLE_Y, 0);
    skis[s].add(boots[s].object);
  }

  // 接觸陰影（貼在 skier 局部雪面上）
  const blob = blobTexture();
  const mulMat = (tint: THREE.Color, op: number) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      uniforms: { uMap: { value: blob }, uTint: { value: tint }, uOp: { value: op } },
      vertexShader:
        'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:
        'uniform sampler2D uMap;uniform vec3 uTint;uniform float uOp;varying vec2 vUv;void main(){float a=texture2D(uMap,vUv).a*uOp;gl_FragColor=vec4(mix(vec3(1.0),uTint,a),1.0);}',
    });

  const contact = (['left', 'right'] as const).map(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    const ski = new THREE.Mesh(g, mulMat(new THREE.Color(0.58, 0.63, 0.72), 0.9));
    ski.scale.set(0.3, 1, 2.1);
    ski.renderOrder = 3;
    skier.add(ski);
    const boot = new THREE.Mesh(g, mulMat(new THREE.Color(0.5, 0.55, 0.65), 0.85));
    boot.scale.set(0.24, 1, 0.6);
    boot.renderOrder = 3;
    skier.add(boot);
    return { ski, boot };
  });
  const bodyBlobGeo = new THREE.PlaneGeometry(1, 1);
  bodyBlobGeo.rotateX(-Math.PI / 2);
  const bodyBlob = new THREE.Mesh(bodyBlobGeo, mulMat(new THREE.Color(0.72, 0.77, 0.86), 0.6));
  bodyBlob.scale.set(1.3, 1, 1.5);
  bodyBlob.renderOrder = 3;
  skier.add(bodyBlob);

  // 環形緩衝無限雪痕
  const trackMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    uniforms: { uDetail: { value: detail } },
    vertexShader: `attribute vec3 aT;varying vec3 vT;varying vec2 vW;varying float vD;
      void main(){
        vT = aT;
        vW = position.xz;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vD = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uDetail;varying vec3 vT;varying vec2 vW;varying float vD;
      void main(){
        float c = vT.x, skid = vT.y, a = vT.z;
        if (a < 0.01) discard;
        vec4 n = texture2D(uDetail, vW / 1.3), m = texture2D(uDetail, vW / 7.0);
        float cut = exp(-c * c * 5.2) * (1.0 - skid);
        float edgeR = (n.b - 0.5) * 0.5 + (m.b - 0.5) * 0.5;
        float sw = smoothstep(1.0, 0.28, abs(c) + edgeR) * (0.42 + 0.58 * m.a) * skid;
        float wallSide = smoothstep(-0.1, 0.3, c);
        float k = a * (cut * (0.85 + 0.2 * wallSide) + sw * 0.42);
        k *= smoothstep(180.0, 35.0, vD);
        gl_FragColor = vec4(mix(vec3(1.0), vec3(0.58, 0.66, 0.80), clamp(k, 0.0, 1.0)), 1.0);
      }`,
  });

  const tracks = {
    left: createRingTrack(trackMat),
    right: createRingTrack(trackMat),
  };
  scene.add(tracks.left.mesh, tracks.right.mesh);

  // 雪霧粒子（世界座標：絮狀雪團 + 飛濺雪粒）
  const NP = 700;
  const NG = 900;
  const mkParticles = (N: number, frag: string, tex: THREE.Texture | null) => {
    const pos = new Float32Array(N * 3).fill(-9999);
    const att = new Float32Array(N * 4);
    const vel = new Float32Array(N * 3);
    const life = new Float32Array(N);
    const maxL = new Float32Array(N).fill(1);
    const s0 = new Float32Array(N);
    const s1 = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aA', new THREE.BufferAttribute(att, 4).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTex: { value: tex }, uScale: { value: 600 }, uSunV: sunView },
      vertexShader: `attribute vec4 aA;uniform float uScale;varying vec4 vA;
        void main(){
          vA = aA;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(900.0, aA.x * uScale / max(0.3, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: frag,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    scene.add(pts);
    return { N, pos, att, vel, life, maxL, s0, s1, geo, mat, pts, head: 0, cap: N };
  };

  const puffs = mkParticles(
    NP,
    `uniform sampler2D uTex;uniform vec3 uSunV;varying vec4 vA;
    void main(){
      float c = cos(vA.w), s = sin(vA.w);
      vec2 q = gl_PointCoord - 0.5;
      q = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + 0.5;
      vec4 t = texture2D(uTex, q);
      float a = t.r * vA.y;
      if (a < 0.004) discard;
      float lit = clamp(t.g * 0.9 + 0.1 + (t.b - 0.5) * 0.5, 0.0, 1.0);
      vec3 col = mix(vec3(0.52, 0.62, 0.78), vec3(1.28, 1.25, 1.2), lit);
      gl_FragColor = vec4(col, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    puffTexture(),
  );

  const grains = mkParticles(
    NG,
    `varying vec4 vA;
    void main(){
      float r = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.28, r) * vA.y;
      if (a < 0.01) discard;
      gl_FragColor = vec4(vec3(1.3, 1.28, 1.25), a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    null,
  );

  function spawnParticle(
    P: typeof puffs,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    s0: number,
    s1: number,
  ) {
    const i = P.head++ % P.cap;
    const o = i * 3;
    P.pos[o] = x;
    P.pos[o + 1] = y;
    P.pos[o + 2] = z;
    P.vel[o] = vx;
    P.vel[o + 1] = vy;
    P.vel[o + 2] = vz;
    P.life[i] = P.maxL[i] = life;
    P.s0[i] = s0;
    P.s1[i] = s1;
    P.att[i * 4 + 3] = Math.random() * 6.283;
  }

  /* ───── 身體部位高亮標記（琥珀色圓環） ───── */
  const ringCanvas = cvs(128, 128);
  const ringCtx = ringCanvas.getContext('2d');
  if (ringCtx) {
    ringCtx.strokeStyle = '#f59e0b';
    ringCtx.lineWidth = 7;
    ringCtx.beginPath();
    ringCtx.arc(64, 64, 58, 0, Math.PI * 2);
    ringCtx.stroke();
  }
  const ringMap = new THREE.CanvasTexture(ringCanvas);
  ringMap.colorSpace = THREE.SRGBColorSpace;
  const marks = [0, 1].map(() => {
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: ringMap, transparent: true, depthTest: false, depthWrite: false }),
    );
    m.renderOrder = 20;
    m.visible = false;
    skier.add(m);
    return m;
  });

  /* ───── 3D 雪面重心投影點（CoM Projection）與支撐面標記 ───── */
  const worldRoot = new THREE.Group();
  scene.add(worldRoot);

  const comGuideGroup = new THREE.Group();
  comGuideGroup.renderOrder = 18;
  skier.add(comGuideGroup);

  const COLOR_GOOD = new THREE.Color('#38bdf8');
  const COLOR_WARN = new THREE.Color('#f59e0b');
  const COLOR_UNWEIGHT = new THREE.Color('#ffffff');
  const COLOR_NEUTRAL = new THREE.Color('#cbd5e1');

  // 1) 前腳掌「靴舌前壓好區」半透明雪面標記帶
  const foreZoneMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const foreZoneMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.18), foreZoneMat);
  foreZoneMesh.rotation.x = -Math.PI / 2;
  foreZoneMesh.position.set(0, 0.014, 0.10);
  comGuideGroup.add(foreZoneMesh);

  // 2) 雙腳支撐基準線（左腳掌 ↔ 右腳掌）
  const bosPositions = new Float32Array(6);
  const bosGeo = new THREE.BufferGeometry();
  bosGeo.setAttribute('position', new THREE.BufferAttribute(bosPositions, 3));
  const bosLine = new THREE.Line(
    bosGeo,
    new THREE.LineBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.55, depthWrite: false }),
  );
  comGuideGroup.add(bosLine);

  // 3) 鉛直雷射垂線（3D 身體重心 → 雪面投影點）
  const plumbPositions = new Float32Array(6);
  const plumbGeo = new THREE.BufferGeometry();
  plumbGeo.setAttribute('position', new THREE.BufferAttribute(plumbPositions, 3));
  const plumbMat = new THREE.LineBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const plumbLine = new THREE.Line(plumbGeo, plumbMat);
  comGuideGroup.add(plumbLine);

  // 4) 雪面重心投影環與中心點
  const comRingMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const comRing = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.095, 28), comRingMat);
  comRing.rotation.x = -Math.PI / 2;
  comGuideGroup.add(comRing);

  const comDotMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const comDot = new THREE.Mesh(new THREE.CircleGeometry(0.032, 20), comDotMat);
  comDot.rotation.x = -Math.PI / 2;
  comGuideGroup.add(comDot);

  // 5) 壓力中心（CoP）小點與 CoM→CoP 貼地連線（呈現承重是否落到外側腳）
  const copDotMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const copDot = new THREE.Mesh(new THREE.CircleGeometry(0.028, 16), copDotMat);
  copDot.rotation.x = -Math.PI / 2;
  comGuideGroup.add(copDot);

  const copLinkPositions = new Float32Array(6);
  const copLinkGeo = new THREE.BufferGeometry();
  copLinkGeo.setAttribute('position', new THREE.BufferAttribute(copLinkPositions, 3));
  const copLinkLine = new THREE.Line(
    copLinkGeo,
    new THREE.LineBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.72, depthWrite: false }),
  );
  comGuideGroup.add(copLinkLine);

  /* ───── 鏡頭與互動狀態 ───── */
  let curState: SkierPhysicsState | null = null;
  let curPose: BodyPose | null = null;
  let preset: CameraPreset = 'chase';
  let snap = true;
  let quality: SceneQuality = 'high';
  let xrayOn = false;
  let comGuideOn = true;
  let cameraDragEnabled = false;
  let hlPart: HighlightPart = null;
  const overlays: WorldOverlay[] = [];

  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.maxPolarAngle = Math.PI * 0.495;

  const drag = { yaw: 0, pitch: 0, active: false, id: -1, x: 0, y: 0 };
  const MIN_PHI = 0.04;
  const MAX_PHI = Math.PI * 0.495;
  let phi0 = 0;
  const tmpOff = new THREE.Vector3();
  const sph = new THREE.Spherical();
  const UP = new THREE.Vector3(0, 1, 0);

  canvas.style.cursor = 'crosshair';
  const onPointerDown = (e: PointerEvent) => {
    if (preset === 'orbit' || preset === 'pov' || e.button > 0) return;
    if (!cameraDragEnabled) return;
    drag.active = true;
    drag.id = e.pointerId;
    drag.x = e.clientX;
    drag.y = e.clientY;
    canvas.style.cursor = 'grabbing';
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.active || e.pointerId !== drag.id || preset === 'orbit' || preset === 'pov') return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const k = Math.PI / Math.max(320, canvas.clientHeight || 480);
    drag.yaw -= dx * k;
    drag.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, drag.pitch - dy * k));
  };
  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId !== drag.id) return;
    drag.active = false;
    drag.id = -1;
    if (preset !== 'orbit') canvas.style.cursor = 'grab';
  };
  const onDblClick = () => {
    if (preset !== 'orbit') {
      drag.yaw = 0;
      drag.pitch = 0;
    }
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('dblclick', onDblClick);

  function applyDrag(pos: THREE.Vector3, target: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    tmpOff.copy(pos).sub(target);
    sph.setFromVector3(tmpOff);
    phi0 = sph.phi;
    if (!drag.yaw && !drag.pitch) return out.copy(pos);
    sph.theta += drag.yaw;
    sph.phi = Math.max(Math.min(MIN_PHI, phi0), Math.min(Math.max(MAX_PHI, phi0), phi0 - drag.pitch));
    return out.copy(target).add(tmpOff.setFromSpherical(sph));
  }

  /* ───── 複用暫存向量（避免每幀 GC） ───── */
  const yAxis = new THREE.Vector3();
  const zAxis = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const invMat = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const soleOff = new THREE.Vector3(0, SOLE_Y, 0);
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const basePos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const skierPrev = new THREE.Vector3();

  function placeMarks() {
    if (!curPose || !hlPart) {
      marks.forEach((m) => (m.visible = false));
      return;
    }
    const p = curPose;
    const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    let pts: { at: V3; r: number }[] = [];
    switch (hlPart) {
      case 'foot':
        pts = [p.left, p.right].map((L) => ({ at: mid(L.heel, L.toe), r: 0.1 }));
        break;
      case 'ankle':
        pts = [p.left, p.right].map((L) => ({ at: L.ankle, r: 0.075 }));
        break;
      case 'knee':
        pts = [p.left, p.right].map((L) => ({ at: L.knee, r: 0.085 }));
        break;
      case 'ski':
        pts = [p.left, p.right].map((L) => ({ at: L.skiCenter, r: 0.14 }));
        break;
      case 'hip':
        pts = [{ at: p.pelvis, r: 0.17 }];
        break;
      case 'upper':
        pts = [{ at: p.chest, r: 0.22 }];
        break;
    }
    marks.forEach((m, i) => {
      const q = pts[i];
      m.visible = !!q;
      if (q) {
        toT(q.at, m.position);
        m.scale.setScalar(q.r * 2.4);
      }
    });
  }

  function updateCamera(dt: number) {
    if (!curState || !curPose) return;
    skier.updateMatrixWorld(true);
    const local = (x: number, y: number, z: number, out = new THREE.Vector3()) =>
      skier.localToWorld(out.set(x, y, z));

    const p = curPose;
    const kn = toT(p.left.knee).add(toT(p.right.knee)).multiplyScalar(0.5);
    const an = toT(p.left.ankle).add(toT(p.right.ankle)).multiplyScalar(0.5);
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(skier.matrixWorld);
    camera.up.set(0, 1, 0);

    let targetFov = 42;
    switch (preset) {
      case 'chase':
        if (terrain.polylines) {
          const pace = THREE.MathUtils.smoothstep(curState.speedMs, 2, 24);
          local(0.46, 1.81 + pace * 0.32, -4.85 - pace * 1.1, desiredPos);
          local(0, 0.45, 1.65 + pace * 1.2, desiredLook);
          targetFov = 43 + pace * 9;
          break;
        }
        local(0.6, 1.9, -4.8, desiredPos);
        local(0.05, 1.05, 2.6, desiredLook);
        targetFov = 44;
        break;
      case 'action':
        local(1.15, 0.72, -2.55, desiredPos);
        local(0.0, 0.78, 2.4, desiredLook);
        targetFov = 52;
        break;
      case 'pov': {
        const hd = toT(p.head);
        local(hd.x, hd.y + 0.04, hd.z + 0.14, desiredPos);
        local(hd.x, hd.y - 0.35, hd.z + 9.0, desiredLook);
        targetFov = 68;
        break;
      }
      case 'side':
        local(-4.8, 1.05, 0.25, desiredPos);
        local(0.0, 0.85, 0.2, desiredLook);
        targetFov = 36;
        break;
      case 'boot':
        local(an.x - 0.65, an.y + 0.2, an.z + 0.85, desiredPos);
        local(an.x, an.y - 0.02, an.z + 0.08, desiredLook);
        targetFov = 34;
        break;
      case 'top':
        local(0, 9.5, -0.8, desiredPos);
        local(0, 0, 0.6, desiredLook);
        targetFov = 38;
        break;
      case 'orbit':
        targetFov = 42;
        break;
    }

    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    const sp = skier.getWorldPosition(tmpV);
    if (preset === 'orbit') {
      if (snap) {
        camera.position.copy(sp).add(new THREE.Vector3(3.2, 2.1, -4.0));
        controls.target.copy(sp).add(new THREE.Vector3(0, 0.9, 0));
      } else {
        tmpV2.copy(sp).sub(skierPrev);
        camera.position.add(tmpV2);
        controls.target.add(tmpV2);
      }
      skierPrev.copy(sp);
      controls.update();
      snap = false;
      return;
    }

    skierPrev.copy(sp);
    if (snap || preset === 'pov') {
      basePos.copy(desiredPos);
      look.copy(desiredLook);
      snap = false;
    } else {
      const a = 1 - Math.exp(-Math.min(0.1, Math.max(0.001, dt)) * 9.0);
      basePos.lerp(desiredPos, a);
      look.lerp(desiredLook, a);
    }

    if (preset === 'pov') {
      camera.position.copy(basePos);
    } else {
      applyDrag(basePos, look, camera.position);
      // 防止鏡頭穿入 3D 雪面以下
      const groundH = terrain.sample(camera.position.x, camera.position.z).height;
      if (camera.position.y < groundH + 0.35) {
        camera.position.y = groundH + 0.35;
      }
    }

    if (preset === 'top') {
      const w = drag.yaw || drag.pitch ? Math.min(1, Math.max(0, (sph.phi - phi0 - 0.2) / 0.5)) : 0;
      camera.up.copy(fwd).lerp(UP, w).normalize();
    }
    camera.lookAt(look);
  }

  function stepParticles(state: SkierPhysicsState | null, pose: BodyPose | null, dt: number) {
    if (state && pose && state.speedMs > 0.6 && state.technique !== 'stance' && state.technique !== 'sidestep') {
      const spdNorm = Math.min(1.6, state.speedMs / 14);
      const isHockey = state.technique === 'hockeyStop';
      const skidBoost = isHockey ? 2.6 : 1.0;

      for (const side of ['left', 'right'] as const) {
        const L = pose[side];
        const skiState = side === 'left' ? state.leftSki : state.rightSki;
        if (L.load < 0.03) continue;

        const sk = Math.min(1, Math.abs(Math.sin(skiState.skidDeg * RAD)));
        const edge = Math.min(1, Math.abs(L.skiRoll) / 40);
        const sgn = L.skiRoll === 0 ? (skiState.skidDeg >= 0 ? 1 : -1) : Math.sign(L.skiRoll);

        // 計算世界座標噴雪起點與側向噴射方向
        const contactLocal = toT(edgeContact(L), tmpV);
        const contactWorld = skier.localToWorld(contactLocal.clone());
        const sprayDirWorld = new THREE.Vector3(sgn, 0.25, 0)
          .transformDirection(skier.matrixWorld)
          .normalize();
        const skiFwdWorld = new THREE.Vector3(0, 0, 1)
          .transformDirection(skier.matrixWorld)
          .normalize();

        const puffRate = (190 * sk * skidBoost + 4 * edge) * spdNorm * (0.35 + L.load);
        const grainRate = (380 * sk * skidBoost + 65 * edge) * spdNorm * (0.35 + L.load);

        const emit = (rate: number, fn: () => void) => {
          let n = rate * dt;
          while (n > 0) {
            if (Math.random() < n) fn();
            n -= 1;
          }
        };

        emit(puffRate, () => {
          const u = -0.55 + Math.random() * 1.2;
          const r = Math.random() ** 2;
          const mag = (0.9 + 3.4 * sk * skidBoost * r);
          spawnParticle(
            puffs,
            contactWorld.x + skiFwdWorld.x * u,
            contactWorld.y + 0.05 + Math.random() * 0.08,
            contactWorld.z + skiFwdWorld.z * u,
            sprayDirWorld.x * mag + state.vx * 0.55 + (Math.random() - 0.5) * 0.7,
            0.6 + (0.8 + 3.2 * sk * skidBoost) * Math.sqrt(r),
            sprayDirWorld.z * mag + state.vz * 0.55 + (Math.random() - 0.5) * 0.7,
            0.55 + Math.random() * 0.85,
            0.18 + Math.random() * 0.22,
            0.55 + sk * 0.85 + Math.random() * 0.5,
          );
        });

        emit(grainRate, () => {
          const u = -0.5 + Math.random() * 1.15;
          const r = Math.random();
          const mag = 1.1 + 4.5 * (sk * skidBoost + 0.25 * edge) * r;
          spawnParticle(
            grains,
            contactWorld.x + skiFwdWorld.x * u,
            contactWorld.y + 0.03,
            contactWorld.z + skiFwdWorld.z * u,
            sprayDirWorld.x * mag + state.vx * 0.5 + (Math.random() - 0.5) * 0.9,
            0.95 + (1.1 + 3.0 * sk * skidBoost) * r,
            sprayDirWorld.z * mag + state.vz * 0.5 + (Math.random() - 0.5) * 0.9,
            0.3 + Math.random() * 0.45,
            0.01 + Math.random() * 0.016,
            0.008,
          );
        });
      }
    }

    for (const [P, g, dragK] of [
      [puffs, 0.7, 1.5],
      [grains, 7.2, 0.65],
    ] as const) {
      for (let i = 0; i < P.cap; i++) {
        if (P.life[i] <= 0) {
          P.att[i * 4 + 1] = 0;
          continue;
        }
        const o = i * 3;
        P.life[i] -= dt;
        const k = 1 - P.life[i] / P.maxL[i];
        P.vel[o + 1] -= g * dt;
        const dd = Math.max(0, 1 - dragK * dt);
        P.vel[o] *= dd;
        P.vel[o + 2] *= dd;
        if (P === puffs) P.vel[o + 1] *= dd;
        P.pos[o] += P.vel[o] * dt;
        P.pos[o + 1] += P.vel[o + 1] * dt;
        P.pos[o + 2] += P.vel[o + 2] * dt;

        // 與 3D 地形高度碰撞（低開銷快速取樣）
        const gh = terrain.sample(P.pos[o], P.pos[o + 2]).height + 0.02;
        if (P.pos[o + 1] < gh) {
          P.pos[o + 1] = gh;
          P.vel[o + 1] *= -0.1;
          if (P === grains) P.life[i] = 0;
        }

        P.att[i * 4] = P.s0[i] + (P.s1[i] - P.s0[i]) * Math.pow(k, 0.6);
        P.att[i * 4 + 1] = P === puffs ? 0.44 * Math.min(1, k * 7) * Math.pow(1 - k, 1.2) : 0.9 * (1 - k * k);
        P.att[i * 4 + 3] += dt * 0.4;
        if (P.life[i] <= 0) P.att[i * 4 + 1] = 0;
      }
      (P.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (P.geo.getAttribute('aA') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  /* ───── 後製目標與效能狀態 ───── */
  const stats = { triangles: 0, calls: 0 };
  const post = makePost();
  let rt: THREE.WebGLRenderTarget | null = null;
  let aoRT: THREE.WebGLRenderTarget | null = null;
  let seed = 0;
  let lastRenderTime = performance.now();

  function usesPost(): boolean {
    return quality === 'high';
  }

  function ensureTarget(w: number, h: number) {
    if (!usesPost()) {
      if (rt) {
        rt.dispose();
        rt = null;
      }
      if (aoRT) {
        aoRT.dispose();
        aoRT = null;
      }
      return;
    }
    if (rt && rt.width === w && rt.height === h) return;
    rt?.dispose();
    rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthBuffer: true,
      depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType),
    });
    rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
    aoRT?.dispose();
    aoRT = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { depthBuffer: false });
  }

  /* ───── 公開 API 實作 ───── */

  function update(
    state: SkierPhysicsState,
    pose: BodyPose,
    dt: number,
    opts?: { replay?: boolean },
  ) {
    curState = state;
    curPose = pose;

    // 1) 依 SPEC §5.1 正交右手基底對齊坡面法線與朝向
    const N = state.terrain.normal;
    yAxis.set(N[0], N[1], N[2]).normalize();
    const hRad = state.headingDeg * RAD;
    zAxis.set(-Math.sin(hRad), 0, Math.cos(hRad));
    zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis));
    if (zAxis.lengthSq() < 1e-6) zAxis.set(0, 0, 1);
    else zAxis.normalize();
    xAxis.crossVectors(yAxis, zAxis).normalize();
    basisMat.makeBasis(xAxis, yAxis, zAxis);

    skier.position.set(state.x, terrainMesh.surfaceY(state.x, state.z, state.terrain.height), state.z);
    skier.quaternion.setFromRotationMatrix(basisMat);

    // 2) 更新人物、雙板、雪靴與接觸陰影
    figure.apply(pose);
    for (const side of ['left', 'right'] as const) {
      const L = pose[side];
      const s = skis[side];
      toT(L.skiCenter, s.position);
      s.rotation.set(0, -L.skiYaw * RAD, L.skiRoll * RAD, 'YXZ');
      s.updateMatrix();
      invMat.copy(s.matrix).invert();
      const ankleLocal = toT(L.ankle, tmpV).applyMatrix4(invMat).sub(soleOff);
      const kneeLocal = toT(L.knee, tmpV2).applyMatrix4(invMat).sub(soleOff);
      boots[side].setShin(ankleLocal, kneeLocal);
    }

    contact.forEach((d, i) => {
      const L = i ? pose.right : pose.left;
      const c = toT(L.skiCenter, tmpV);
      const lift = Math.max(0, Math.min(1, 1 - (c.y - 0.04 - 0.05) / 0.14));
      for (const m of [d.ski, d.boot]) {
        m.position.set(c.x, 0.008, c.z);
        m.rotation.y = -L.skiYaw * RAD;
        (m.material as THREE.ShaderMaterial).uniforms.uOp.value = (m === d.ski ? 0.9 : 0.85) * lift;
      }
    });
    const pc = toT(pose.pelvis, tmpV);
    bodyBlob.position.set(pc.x, 0.006, pc.z + 0.1);

    // 2b) 更新 3D 雪面重心投影點（CoM Projection）與支撐面標記
    comGuideGroup.visible = comGuideOn && !state.fallen;
    if (comGuideGroup.visible) {
      const comT = toT(pose.com, tmpV);
      const copT = toT(pose.cop, tmpV2);
      const lAnk = pose.left.skiCenter;
      const rAnk = pose.right.skiCenter;

      // 支撐面基準線（左腳掌中心 ↔ 右腳掌中心）
      bosPositions[0] = -lAnk[0];
      bosPositions[1] = 0.017;
      bosPositions[2] = lAnk[2];
      bosPositions[3] = -rAnk[0];
      bosPositions[4] = 0.017;
      bosPositions[5] = rAnk[2];
      (bosGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

      // 鉛直雷射垂線（3D 重心 → 雪面投影點）
      plumbPositions[0] = comT.x;
      plumbPositions[1] = Math.max(0.05, comT.y);
      plumbPositions[2] = comT.z;
      plumbPositions[3] = comT.x;
      plumbPositions[4] = 0.022;
      plumbPositions[5] = comT.z;
      (plumbGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

      // 雪面重心投影環與中心點
      comRing.position.set(comT.x, 0.021, comT.z);
      comDot.position.set(comT.x, 0.023, comT.z);

      // 壓力中心（CoP）小點與 CoM→CoP 貼地連線
      copDot.position.set(copT.x, 0.022, copT.z);
      copLinkPositions[0] = comT.x;
      copLinkPositions[1] = 0.02;
      copLinkPositions[2] = comT.z;
      copLinkPositions[3] = copT.x;
      copLinkPositions[4] = 0.02;
      copLinkPositions[5] = copT.z;
      (copLinkGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

      // 依生物力學狀態決定雷射與投影點顏色
      const isWarn =
        state.foreAft < -0.22 ||
        state.diagnostic.code === 'backseat' ||
        state.diagnostic.code === 'wrong_foot' ||
        state.diagnostic.code === 'edge_catch_risk';
      const isUnweight = state.normalG < 0.80;
      const isGoodFore = state.foreAft >= 0.06;

      const activeCol = isWarn
        ? COLOR_WARN
        : isUnweight
          ? COLOR_UNWEIGHT
          : isGoodFore
            ? COLOR_GOOD
            : COLOR_NEUTRAL;

      plumbMat.color.copy(activeCol);
      comRingMat.color.copy(activeCol);
      comRing.scale.setScalar(isUnweight ? 1.25 : isWarn ? 1.15 : 1.0);
      foreZoneMat.opacity = isGoodFore ? 0.24 : isWarn ? 0.08 : 0.14;
    }

    // 3) 太陽陰影、天空盒與遠山跟隨滑雪者
    skier.updateMatrixWorld(true);
    sun.target.position.set(state.x, state.terrain.height + 0.9, state.z);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 28);
    sky.position.set(state.x, state.terrain.height, state.z);
    mountains.position.set(state.x, Math.min(120, state.terrain.height * 0.45), state.z);

    // 4) 環形緩衝無限雪痕寫入（重播模式暫停寫入，保留原軌跡）
    if (!opts?.replay && state.speedMs > 0.35 && !state.fallen) {
      for (const side of ['left', 'right'] as const) {
        const L = pose[side];
        const skiState = side === 'left' ? state.leftSki : state.rightSki;
        const ecLocal = toT(edgeContact(L), tmpV);
        const ecWorld = skier.localToWorld(ecLocal);
        const ts = terrain.sample(ecWorld.x, ecWorld.z);
        const lift = 0.016;
        const wx = ecWorld.x + ts.normal[0] * lift;
        const wy = terrainMesh.surfaceY(ecWorld.x, ecWorld.z, ts.height) + ts.normal[1] * lift;
        const wz = ecWorld.z + ts.normal[2] * lift;

        const sk = Math.min(1, Math.abs(Math.sin(skiState.skidDeg * RAD)));
        const skidAmt = skiState.carving ? 0 : Math.min(1, Math.max(0, (sk - 0.12) / 0.32));
        const edge = Math.min(1, Math.abs(L.skiRoll) / 26);
        const width = 0.05 + 0.018 * edge + 1.15 * sk * skidAmt;
        const strength =
          L.load > 0.03 ? Math.min(1, 0.45 + 0.85 * L.load) * Math.max(0.32, Math.max(edge, skidAmt)) : 0;

        tracks[side].append(wx, wy, wz, ts.normal[0], ts.normal[1], ts.normal[2], skidAmt, width, strength);
      }
    }

    // 5) 纜車、粒子、部位高亮、擴充 Overlay 與鏡頭更新
    props.update(dt);
    stepParticles(state, pose, dt);
    placeMarks();
    for (let i = 0; i < overlays.length; i++) {
      overlays[i].update(state, dt);
    }
    updateCamera(dt);
  }

  function render() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastRenderTime) / 1000);
    lastRenderTime = now;

    if (preset === 'orbit') {
      controls.update();
    } else if (curState && curPose && dt > 0) {
      // 即使物理暫停（如重播暫停），仍保持鏡頭拖曳即時反應
      if (drag.active) updateCamera(dt);
    }

    camera.updateMatrixWorld();
    sunView.value.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse);

    if (usesPost() && rt) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      stats.triangles = renderer.info.render.triangles;
      stats.calls = renderer.info.render.calls;

      const u = post.mat.uniforms;
      u.tColor.value = rt.texture;
      u.tDepth.value = rt.depthTexture;
      u.uNear.value = camera.near;
      u.uFar.value = camera.far;
      u.uProjInv.value.copy(camera.projectionMatrixInverse);
      u.uProjScale.value = u.uRes.value.y / (2 * Math.tan((camera.fov * RAD) / 2));
      u.uFocus.value = preset === 'pov' ? 12 : camera.position.distanceTo(look);
      u.uAO.value = 1;
      u.uDof.value = xrayOn || preset === 'pov' ? 0 : 1;
      u.uVig.value = 1;
      u.uSeed.value = seed = (seed + 1) % 64;

      if (aoRT) {
        renderer.setRenderTarget(aoRT);
        renderer.render(post.aoScene, post.cam);
        u.tAO.value = aoRT.texture;
      }
      renderer.setRenderTarget(null);
      renderer.render(post.scene, post.cam);
    } else {
      renderer.render(scene, camera);
      stats.triangles = renderer.info.render.triangles;
      stats.calls = renderer.info.render.calls;
    }
  }

  function setCamera(next: CameraPreset) {
    preset = next;
    controls.enabled = next === 'orbit';
    canvas.style.touchAction = next === 'orbit' ? 'none' : 'pan-y';
    drag.yaw = 0;
    drag.pitch = 0;
    drag.active = false;
    canvas.style.cursor = next === 'pov' ? 'default' : cameraDragEnabled ? 'grab' : 'crosshair';
    figure.setHeadVisible(next !== 'pov');
    snap = true;
    updateCamera(0.016);
  }

  function getCamera(): CameraPreset {
    return preset;
  }

  function setXray(on: boolean) {
    xrayOn = on;
    figure.setXray(on);
    boots.left.setXray(on);
    boots.right.setXray(on);
  }

  function getXray(): boolean {
    return xrayOn;
  }

  function setComGuide(on: boolean) {
    comGuideOn = on;
    comGuideGroup.visible = on;
  }

  function getComGuide(): boolean {
    return comGuideOn;
  }

  function setCameraDragEnabled(enabled: boolean) {
    cameraDragEnabled = enabled;
    if (!enabled) {
      drag.active = false;
      drag.id = -1;
    }
    if (preset !== 'pov' && preset !== 'orbit') {
      canvas.style.cursor = enabled ? 'grab' : 'crosshair';
    }
  }

  function getWorldRoot(): THREE.Group {
    return worldRoot;
  }

  function setQuality(q: SceneQuality) {
    quality = q;
    const hi = q === 'high';
    renderer.setPixelRatio(hi ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    sun.shadow.mapSize.setScalar(hi ? 2048 : 1024);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      (sun.shadow as { map: unknown }).map = null;
    }
    props.setQuality(q);
    puffs.cap = hi ? NP : Math.floor(NP * 0.4);
    grains.cap = hi ? NG : Math.floor(NG * 0.35);
    for (const P of [puffs, grains]) {
      for (let i = P.cap; i < P.N; i++) {
        P.life[i] = 0;
        P.att[i * 4 + 1] = 0;
      }
    }
    resize();
  }

  function setHighlight(part: HighlightPart) {
    hlPart = part;
    placeMarks();
  }

  function clearTracks() {
    snap = true;
    tracks.left.clear();
    tracks.right.clear();
  }

  function addOverlay(overlay: WorldOverlay) {
    overlays.push(overlay);
  }

  function resize() {
    const w = canvas.clientWidth || canvas.width || window.innerWidth;
    const h = canvas.clientHeight || canvas.height || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    const b = renderer.getDrawingBufferSize(new THREE.Vector2());
    ensureTarget(b.x, b.y);
    post.mat.uniforms.uRes.value.copy(b);
    const scVal = b.y / (2 * Math.tan((camera.fov * RAD) / 2));
    puffs.mat.uniforms.uScale.value = scVal;
    grains.mat.uniforms.uScale.value = scVal;
  }

  function dispose() {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('dblclick', onDblClick);
    for (const ov of overlays) ov.dispose();
    overlays.length = 0;
    props.dispose();
    controls.dispose();
    rt?.dispose();
    aoRT?.dispose();
    detail.dispose();
    oldTrails.dispose();
    blob.dispose();
    ringMap.dispose();
    puffs.mat.uniforms.uTex.value.dispose();
    environment.dispose();
    sun.shadow.dispose();
    scene.remove(props.group);
    for (const root of [scene, post.scene, post.aoScene]) {
      root.traverse(obj => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (!mesh.material) return;
        for (const mat of [mesh.material].flat()) {
          for (const value of Object.values(mat)) {
            if (value instanceof THREE.Texture) value.dispose();
          }
          mat.dispose();
        }
      });
    }
    // Three initializes empty 3D textures when reusing this canvas.
    renderer.resetState();
    renderer.dispose();
  }

  figure.setHeadVisible(true);
  resize();

  return {
    update,
    render,
    setCamera,
    getCamera,
    setXray,
    getXray,
    setComGuide,
    getComGuide,
    setCameraDragEnabled,
    getWorldRoot,
    setQuality,
    setHighlight,
    clearTracks,
    addOverlay,
    resize,
    dispose,
    stats,
  };
}
