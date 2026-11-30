import { describe, expect, it } from 'vitest';
import { createResortTerrain, getTrailPaths } from '../src/world/terrain';

describe('Resort Terrain (3D Alpine Heightfield & Trails)', () => {
  const terrain = createResortTerrain();
  const trails = getTrailPaths();

  it('exposes all 4 required spawn points on groomed trails with valid headings', () => {
    const ids = terrain.spawns.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['summit', 'black_top', 'mid_blue', 'green_top']));
    expect(terrain.spawns).toHaveLength(4);

    for (const sp of terrain.spawns) {
      const s = terrain.sample(sp.x, sp.z);
      expect(s.trail).toBe(sp.trail);
      expect(s.groomed).toBeGreaterThanOrEqual(0.99);
      expect(s.boundaryMargin).toBeGreaterThan(5);
      expect(Number.isFinite(sp.headingDeg)).toBe(true);
    }
  });

  it('matches target slope ranges along Black (16°..25°), Blue (9°..17°), and Green (5°..10°)', () => {
    const byId = Object.fromEntries(trails.map((t) => [t.id, t]));

    // Black: z ∈ [20, 560] (before merge taper into Blue)
    for (let z = 20; z <= 560; z += 20) {
      const x = byId.black.centerAtZ(z);
      const s = terrain.sample(x, z);
      expect(s.trail).toBe('black');
      expect(s.groomed).toBe(1);
      expect(s.slopeDeg).toBeGreaterThanOrEqual(16);
      expect(s.slopeDeg).toBeLessThanOrEqual(25);
    }

    // Blue: z ∈ [220, 1020] (before base plaza taper)
    for (let z = 220; z <= 1020; z += 25) {
      const x = byId.blue.centerAtZ(z);
      const s = terrain.sample(x, z);
      expect(s.groomed).toBe(1);
      expect(s.slopeDeg).toBeGreaterThanOrEqual(9);
      expect(s.slopeDeg).toBeLessThanOrEqual(17);
    }

    // Green: z ∈ [520, 1020] (before base plaza taper)
    for (let z = 520; z <= 1020; z += 25) {
      const x = byId.green.centerAtZ(z);
      const s = terrain.sample(x, z);
      expect(s.trail).toBe('green');
      expect(s.groomed).toBe(1);
      expect(s.slopeDeg).toBeGreaterThanOrEqual(5);
      expect(s.slopeDeg).toBeLessThanOrEqual(10);
    }
  });

  it('tapers smoothly to a gentle Base Lodge runout plaza (1°..3.5°) at z ∈ [1110, 1210]', () => {
    for (let z = 1120; z <= 1210; z += 15) {
      const s = terrain.sample(0, z);
      expect(s.groomed).toBe(1);
      expect(s.slopeDeg).toBeGreaterThanOrEqual(1);
      expect(s.slopeDeg).toBeLessThanOrEqual(3.5);
    }
  });

  it('produces unit normals with ny > 0 and orthogonal unit fallLine vectors', () => {
    for (let z = 0; z <= 1200; z += 60) {
      for (let x = -120; x <= 120; x += 30) {
        const s = terrain.sample(x, z);
        const nLen = Math.hypot(s.normal[0], s.normal[1], s.normal[2]);
        expect(nLen).toBeCloseTo(1, 5);
        expect(s.normal[1]).toBeGreaterThan(0);

        const fLen = Math.hypot(s.fallLine[0], s.fallLine[1], s.fallLine[2]);
        expect(fLen).toBeCloseTo(1, 5);

        const dot =
          s.normal[0] * s.fallLine[0] +
          s.normal[1] * s.fallLine[1] +
          s.normal[2] * s.fallLine[2];
        expect(Math.abs(dot)).toBeLessThan(1e-4);
      }
    }
  });

  it('is C^1 continuous with no cliff steps across the entire resort', () => {
    const step = 0.5;
    for (let z = 0; z <= 1180; z += 40) {
      for (let x = -110; x <= 110; x += 22) {
        const s0 = terrain.sample(x, z);
        const sx = terrain.sample(x + step, z);
        const sz = terrain.sample(x, z + step);

        // No sudden height jump (> 1.5m over 0.5m)
        expect(Math.abs(sx.height - s0.height)).toBeLessThan(1.5);
        expect(Math.abs(sz.height - s0.height)).toBeLessThan(1.5);

        // Normal changes smoothly (dot product > 0.98 over 0.5m)
        const dotX =
          s0.normal[0] * sx.normal[0] +
          s0.normal[1] * sx.normal[1] +
          s0.normal[2] * sx.normal[2];
        const dotZ =
          s0.normal[0] * sz.normal[0] +
          s0.normal[1] * sz.normal[1] +
          s0.normal[2] * sz.normal[2];
        expect(dotX).toBeGreaterThan(0.98);
        expect(dotZ).toBeGreaterThan(0.98);
      }
    }
  });

  it('classifies off-piste and safety net boundaryMargin accurately', () => {
    // Far west & far east are off-piste and outside safety nets
    const farWest = terrain.sample(-160, 500);
    const farEast = terrain.sample(160, 500);
    expect(farWest.trail).toBe('offpiste');
    expect(farWest.groomed).toBe(0);
    expect(farWest.boundaryMargin).toBeLessThan(0);

    expect(farEast.trail).toBe('offpiste');
    expect(farEast.groomed).toBe(0);
    expect(farEast.boundaryMargin).toBeLessThan(0);

    // Past base lodge or above summit is outside safety boundary
    expect(terrain.sample(0, 1235).boundaryMargin).toBeLessThan(0);
    expect(terrain.sample(0, -30).boundaryMargin).toBeLessThan(0);

    // Shoulder transition between groomed = 1 and groomed = 0 over 4m
    const green = trails.find((t) => t.id === 'green')!;
    const z = 750;
    const edgeX = green.centerAtZ(z) + green.halfWidthAtZ(z);
    expect(terrain.sample(edgeX - 0.5, z).groomed).toBe(1);
    const midShoulder = terrain.sample(edgeX + 2.0, z).groomed;
    expect(midShoulder).toBeGreaterThan(0.2);
    expect(midShoulder).toBeLessThan(0.8);
    expect(terrain.sample(edgeX + 5.0, z).groomed).toBe(0);
    expect(terrain.sample(edgeX + 5.0, z).trail).toBe('offpiste');
  });
});
