import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createNaebaTerrain } from '../src/world/naeba-terrain';
import { gameXZToLatLng, latLngToGameXZ } from '../src/world/naeba-geo';
import { createInitialPhysicsState, defaultControlInput, stepPhysics } from '../src/physics/engine';
import { balanceAtGate, labInput } from '../src/input/lab-drills';

const meta = JSON.parse(readFileSync('public/data/naeba-meta.json', 'utf8'));
const bytes = readFileSync('public/data/naeba-heights.f32');
const heights = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
const terrain = createNaebaTerrain({ ...meta, heights });
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

it('projects the hotel downhill and round trips the map', () => {
  const f = meta.frame;
  const base = latLngToGameXZ(f, f.hotelBase);
  expect(base.x).toBeCloseTo(0);
  expect(base.z).toBeGreaterThan(1700);
  const p = latLngToGameXZ(f, gameXZToLatLng(f, 112, 742));
  expect(p.x).toBeCloseTo(112);
  expect(p.z).toBeCloseTo(742);
  expect(terrain.polylines).toHaveLength(13);
  expect(terrain.lifts).toHaveLength(5);
});

it('starts on the four marked courses and skis downhill for two seconds', () => {
  expect(terrain.spawns).toHaveLength(4);
  for (const sp of terrain.spawns) {
    let state = createInitialPhysicsState(terrain, sp.id);
    expect(state.terrain.route?.slice(0, 2)).toBe(sp.name.slice(0, 2));
    expect(state.terrain.boundaryMargin).toBeGreaterThan(0);
    expect(state.terrain.groomed).toBeGreaterThan(0.5);
    for (let i = 0; i < 120; i++) {
      state = stepPhysics(state, defaultControlInput('assisted'), terrain, 1 / 60);
      expect(state.fallen).toBe(false);
      expect(state.speedMs).toBeLessThan(22);
      expect(state.terrain.boundaryMargin).toBeGreaterThan(0);
    }
    expect(Math.hypot(sp.x - state.x, sp.z - state.z)).toBeGreaterThan(1);
  }
});

it('keeps tangent fall lines and continuous normals across the DEM and each run', () => {
  const b = terrain.bounds;
  const above: ReturnType<typeof terrain.sample>[] = [];
  for (let z = b.minZ; z <= b.maxZ; z += 0.5) {
    let left;
    for (let x = b.minX, i = 0; x <= b.maxX; x += 0.5, i++) {
      const s = terrain.sample(x, z);
      if (!(
        s.normal[1] > 0 &&
        Math.abs(dot(s.normal, s.normal) - 1) < 1e-6 &&
        Math.abs(dot(s.normal, s.fallLine)) < 1e-4
      ))
        throw Error('Invalid surface at ' + [x, z]);
      for (const n of [left, above[i]]) {
        if (n && !(Math.abs(s.height - n.height) < 1.5 && dot(s.normal, n.normal) > 0.98))
          throw Error('Surface discontinuity at ' + [x, z]);
      }
      left = above[i] = s;
    }
  }
}, 60000);

it('fades grooming over 4.5 metres and puts the fence 16 metres outside', () => {
  const isolated = createNaebaTerrain({
    ...meta,
    heights,
    trails: [
      {
        ...meta.trails[0],
        halfWidthM: 20,
        points: [
          { x: 0, z: 50 },
          { x: 0, z: 150 },
        ],
      },
    ],
  });
  let previous = 1;
  for (let d = 0; d <= 4.5; d += 0.25) {
    const s = isolated.sample(20 + d, 100);
    expect(s.groomed).toBeLessThanOrEqual(previous);
    expect(s.boundaryMargin).toBeCloseTo(16 - d);
    previous = s.groomed;
  }
  expect(previous).toBe(0);
  expect(isolated.sample(40, 100).trail).toBe('offpiste');
  expect(isolated.sample(40, 100).boundaryMargin).toBeLessThan(0);
  const start = createInitialPhysicsState(isolated);
  const bounced = stepPhysics(
    {
      ...start,
      x: 35.99,
      z: 100,
      terrain: isolated.sample(35.99, 100),
      vx: 6,
      vz: 0,
      speedMs: 6,
      headingDeg: -90,
      travelDeg: -90,
    },
    defaultControlInput('assisted'),
    isolated,
    1 / 60,
  );
  expect(bounced.terrain.boundaryMargin).toBeGreaterThan(0);
  expect(bounced.vx).toBeLessThan(0);
});

it('transfers outside pressure, releases the edges and closes the wedge', () => {
  const input = defaultControlInput('assisted');
  expect(labInput(input, 'parallel', 0).weightBiasInput).toBeLessThan(0);
  expect(labInput(input, 'parallel', 120).weightBiasInput).toBeGreaterThan(0);
  expect(labInput(input, 'carve', 60).edgeInput).toBeCloseTo(0);
  expect(labInput(input, 'linked', 49).polePlantTrigger).toBe(false);
  expect(labInput(input, 'carve', 49).polePlantTrigger).toBe(true);
  expect(labInput(input, 'christie', 0).wedgeTargetDeg).toBe(21);
  expect(labInput(input, 'christie', 400).wedgeTargetDeg).toBe(0);
});

it('demonstrates each lab technique in live physics', () => {
  for (const sp of terrain.spawns) {
    const stance = createInitialPhysicsState(terrain, sp.id);
    const balance = balanceAtGate(
      stance,
      labInput(defaultControlInput('assisted'), 'stance', 120),
      1 / 60,
    );
    expect(balance.leftSki.loadShare).toBeLessThan(balance.rightSki.loadShare);
    expect(balance.speedMs).toBe(0);
    for (const [mode, target] of [
      ['glide', 'glide'],
      ['sidestep', 'sidestep'],
      ['wedgeTurn', 'wedgeTurn'],
      ['linked', 'wedgeTurn'],
      ['parallel', 'parallelTurn'],
      ['carve', 'carving'],
      ['wedge', 'snowplow'],
      ['christie', 'wedgeChristie'],
      ['hockey', 'hockeyStop'],
    ] as const) {
      let s = createInitialPhysicsState(terrain, sp.id);
      const techniques = new Set<string>();
      if (mode === 'sidestep') s = { ...s, headingDeg: 90, travelDeg: 90 };
      for (let frame = mode === 'sidestep' || mode === 'glide' ? 0 : -90; frame < 480; frame++) {
        const input = defaultControlInput('assisted');
        s = stepPhysics(s, frame < 0 ? input : labInput(input, mode, frame), terrain, 1 / 60);
        techniques.add(s.technique);
      }
      expect(techniques, sp.id + ' ' + mode).toContain(target);
      expect(techniques).not.toContain('fallen');
    }
  }
});
