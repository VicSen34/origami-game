import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_RIG } from '../data/interaction';
import { CameraRig } from './camera';

describe('camera rig', () => {
  it('looks straight down without degenerating', () => {
    const rig = new CameraRig(() => {});
    rig.frame(new THREE.Vector3(), 0.1);
    rig.orbit(0, 10_000); // drag far down: clamps to the top view
    const forward = rig.camera.getWorldDirection(new THREE.Vector3());
    expect(forward.y).toBeCloseTo(-1);
    expect(rig.camera.matrixWorld.elements.every(Number.isFinite)).toBe(true);
  });

  it('never goes below the table and respects zoom limits', () => {
    const rig = new CameraRig(() => {});
    rig.frame(new THREE.Vector3(), 0.1);
    rig.orbit(0, -10_000);
    rig.zoom(1e-6);
    expect(rig.camera.position.length()).toBeCloseTo(CAMERA_RIG.minDistance);
    expect(rig.camera.position.y).toBeGreaterThanOrEqual(CAMERA_RIG.minHeight - 1e-9);
    rig.zoom(1e9);
    expect(rig.camera.position.length()).toBeCloseTo(CAMERA_RIG.maxDistance);
  });

  it('asks for a frame whenever it moves', () => {
    let requests = 0;
    const rig = new CameraRig(() => requests++);
    rig.orbit(5, 5);
    rig.zoom(1.1);
    expect(requests).toBe(2);
  });
});
