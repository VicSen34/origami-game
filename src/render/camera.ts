import * as THREE from 'three';
import { CAMERA_RIG } from '../data/interaction';

/**
 * Orbit camera around the paper's centre, in spherical coordinates. The polar
 * angle is measured from straight down (0), and the camera can look straight
 * down: its up vector is derived from the azimuth, so there is no singularity
 * at the top view. Clamped so the camera never goes below the table.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private readonly target = new THREE.Vector3();
  private azimuth: number = CAMERA_RIG.initialAzimuth;
  private polar: number = CAMERA_RIG.initialPolar;
  private distance = 0.6;
  /** Radius of the thing framed at start-up (the sheet). */
  private framedRadius = 0.1;
  /** Once the player zooms, a resize no longer refits the distance. */
  private userZoomed = false;
  private readonly offset = new THREE.Vector3();

  constructor(private readonly onChange: () => void) {
    this.camera = new THREE.PerspectiveCamera(CAMERA_RIG.fovDeg, 1, CAMERA_RIG.near, CAMERA_RIG.far);
  }

  /** Aim at a circle of `radius` around `center` on the table and back off until it is in view. */
  frame(center: THREE.Vector3, radius: number, polar: number = CAMERA_RIG.initialPolar): void {
    this.target.copy(center);
    this.framedRadius = radius;
    this.polar = polar;
    this.azimuth = CAMERA_RIG.initialAzimuth;
    this.userZoomed = false;
    this.fit();
  }

  /** Call after the camera's aspect changes. */
  refit(): void {
    if (!this.userZoomed) this.fit();
    else this.apply();
  }

  orbit(dxPx: number, dyPx: number): void {
    this.azimuth -= dxPx * CAMERA_RIG.radiansPerPx;
    this.polar -= dyPx * CAMERA_RIG.radiansPerPx;
    this.apply();
  }

  /** factor > 1 moves away. */
  zoom(factor: number): void {
    this.distance *= factor;
    this.userZoomed = true;
    this.apply();
  }

  private fit(): void {
    const halfV = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const halfH = Math.atan(Math.tan(halfV) * this.camera.aspect);
    this.distance = (this.framedRadius * CAMERA_RIG.fitMargin) / Math.tan(Math.min(halfV, halfH));
    this.apply();
  }

  private apply(): void {
    this.distance = THREE.MathUtils.clamp(this.distance, CAMERA_RIG.minDistance, CAMERA_RIG.maxDistance);
    // Highest polar angle that still keeps the camera above minHeight at this distance.
    const lowest = Math.acos(THREE.MathUtils.clamp(CAMERA_RIG.minHeight / this.distance, -1, 1));
    this.polar = THREE.MathUtils.clamp(this.polar, CAMERA_RIG.minPolar, Math.min(CAMERA_RIG.maxPolar, lowest));

    const s = Math.sin(this.polar);
    const c = Math.cos(this.polar);
    const sa = Math.sin(this.azimuth);
    const ca = Math.cos(this.azimuth);
    this.offset.set(s * sa, c, s * ca);
    this.camera.position.copy(this.target).addScaledVector(this.offset, this.distance);
    // Perpendicular to the view direction and pointing "away" on the table; equals world up when level.
    this.camera.up.set(-c * sa, s, -c * ca);
    this.camera.lookAt(this.target);
    this.onChange();
  }
}
