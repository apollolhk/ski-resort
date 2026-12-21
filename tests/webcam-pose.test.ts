import { describe, expect, it } from 'vitest';
import {
  extractPoseMetrics,
  mapPoseToSkiAxes,
  type PoseCalibration,
  type PoseLandmarkLike,
} from '../src/input/webcam-pose';

function makePose(opts: {
  cx?: number;
  shoulderW?: number;
  shoulderY?: number;
  hipY?: number;
  ankleW?: number;
  wristW?: number;
  ankleVis?: number;
}): PoseLandmarkLike[] {
  const cx = opts.cx ?? 0.5;
  const sw = opts.shoulderW ?? 0.22;
  const sy = opts.shoulderY ?? 0.32;
  const hy = opts.hipY ?? 0.58;
  const aw = opts.ankleW ?? 0.16;
  const ww = opts.wristW ?? 0.28;
  const avis = opts.ankleVis ?? 0.9;

  const lms: PoseLandmarkLike[] = Array.from({ length: 33 }, () => ({
    x: cx,
    y: 0.5,
    visibility: 0.9,
  }));

  lms[11] = { x: cx + sw * 0.5, y: sy, visibility: 0.95 };
  lms[12] = { x: cx - sw * 0.5, y: sy, visibility: 0.95 };
  lms[15] = { x: cx + ww * 0.5, y: hy, visibility: 0.9 };
  lms[16] = { x: cx - ww * 0.5, y: hy, visibility: 0.9 };
  lms[23] = { x: cx + sw * 0.4, y: hy, visibility: 0.95 };
  lms[24] = { x: cx - sw * 0.4, y: hy, visibility: 0.95 };
  lms[27] = { x: cx + aw * 0.5, y: 0.88, visibility: avis };
  lms[28] = { x: cx - aw * 0.5, y: 0.88, visibility: avis };
  return lms;
}

describe('Phase 3 Webcam Pose Mapping', () => {
  const baseCal: PoseCalibration = {
    centerX: 0.5,
    shoulderY: 0.32,
    hipY: 0.58,
    shoulderWidth: 0.22,
    ankleWidth: 0.16,
    wristSpan: 0.28,
    fullBody: true,
  };

  it('returns near-zero controls in neutral calibrated stance', () => {
    const m = extractPoseMetrics(makePose({}));
    expect(m.valid).toBe(true);
    expect(m.fullBody).toBe(true);
    const axes = mapPoseToSkiAxes(m, baseCal);
    expect(Math.abs(axes.edgeTarget)).toBeLessThan(0.01);
    expect(Math.abs(axes.foreAftTarget)).toBeLessThan(0.01);
    expect(Math.abs(axes.flexTarget)).toBeLessThan(0.01);
    expect(axes.wedgeTargetDeg).toBeCloseTo(0, 2);
  });

  it('maps mirrored lateral weight shift to right/left edging', () => {
    // User leans to their right -> camera x decreases -> positive edgeTarget (right turn)
    const rightLean = extractPoseMetrics(makePose({ cx: 0.38 }));
    const rightAxes = mapPoseToSkiAxes(rightLean, baseCal);
    expect(rightAxes.edgeTarget).toBeGreaterThan(0.6);

    // User leans to their left -> camera x increases -> negative edgeTarget (left turn)
    const leftLean = extractPoseMetrics(makePose({ cx: 0.62 }));
    const leftAxes = mapPoseToSkiAxes(leftLean, baseCal);
    expect(leftAxes.edgeTarget).toBeLessThan(-0.6);
  });

  it('detects shin-press forward lean vs backseat from relative shoulder scale', () => {
    const forward = extractPoseMetrics(makePose({ shoulderW: 0.25 }));
    expect(mapPoseToSkiAxes(forward, baseCal).foreAftTarget).toBeGreaterThan(0.6);

    const backseat = extractPoseMetrics(makePose({ shoulderW: 0.19 }));
    expect(mapPoseToSkiAxes(backseat, baseCal).foreAftTarget).toBeLessThan(-0.6);
  });

  it('maps crouch drop to positive flex and wide ankle spread to snowplow wedge', () => {
    const crouchWedge = extractPoseMetrics(
      makePose({ shoulderY: 0.42, hipY: 0.68, ankleW: 0.31 })
    );
    const axes = mapPoseToSkiAxes(crouchWedge, baseCal);
    expect(axes.flexTarget).toBeGreaterThan(0.7);
    expect(axes.wedgeTargetDeg).toBeGreaterThan(22);
  });

  it('falls back to upper-body arm-spread wedge when ankles are out of frame', () => {
    const upperCal: PoseCalibration = { ...baseCal, fullBody: false };
    const armsWide = extractPoseMetrics(makePose({ ankleVis: 0.1, wristW: 0.58 }));
    expect(armsWide.fullBody).toBe(false);
    const axes = mapPoseToSkiAxes(armsWide, upperCal);
    expect(axes.wedgeTargetDeg).toBeGreaterThan(24);
  });
});
