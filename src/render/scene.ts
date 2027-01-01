import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CAMERA_RIG } from '../data/interaction';
import { PAPER, ROOM } from '../data/scene';
import type { QualityPreset } from '../data/quality';
import { CameraRig } from './camera';
import type { Vec2 } from '../fold';
import type { ScreenPoint } from '../input/gestures';
import type { Projector } from '../input/snap';
import { GuideLayer } from './guide';
import { Loupe } from './loupe';
import { FoldOverlay } from './overlay';
import { PaperMesh } from './paperMesh';
import { toWorld } from './paperLayout';
import { createTable } from './table';

/**
 * Renderer, lights, the table and the paper. Draws only when asked
 * (`requestRender` comes from the frame loop); camera moves and resizes ask
 * for a frame themselves.
 */
export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  readonly paper = new PaperMesh();
  readonly overlay = new FoldOverlay();
  readonly loupe: Loupe;
  readonly guide: GuideLayer;
  /** Paper (view frame) ↔ screen, on the table plane under the paper. */
  readonly projector: Projector;
  /** Height of the paper's top layer, for the loupe's centre. */
  topHeight: number = PAPER.lift;
  private readonly raycaster = new THREE.Raycaster();
  private readonly tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PAPER.lift);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly quality: QualityPreset,
    private readonly requestRender: () => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;

    this.scene.background = new THREE.Color(ROOM.background);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = ROOM.environmentIntensity;
    pmrem.dispose();

    const { sky, ground, intensity } = ROOM.hemisphere;
    this.scene.add(new THREE.HemisphereLight(sky, ground, intensity));
    this.scene.add(this.createWindowLight());

    this.scene.add(createTable());
    this.scene.add(this.paper.mesh);
    this.scene.add(this.overlay.group);

    this.rig = new CameraRig(requestRender);
    this.viewTable();

    this.projector = { toScreen: (p) => this.toScreen(p), toPaper: (s) => this.toPaper(s) };
    this.loupe = new Loupe(canvas.parentElement ?? document.body, this.rig.camera, this.projector.toScreen);
    this.guide = new GuideLayer(canvas, this.projector.toScreen);

    this.resize();
    window.addEventListener('resize', this.resize);
  }

  /** The camera's usual view of the paper on the table. */
  viewTable(): void {
    this.rig.frame(new THREE.Vector3(0, 0, 0), (PAPER.size * Math.SQRT2) / 2);
  }

  /** From the side, for a finished figure standing on the table. */
  viewStanding(): void {
    this.rig.frame(new THREE.Vector3(0, PAPER.size * 0.3, 0), PAPER.size * 0.5, CAMERA_RIG.finalPolar);
  }

  render(): void {
    this.renderer.render(this.scene, this.rig.camera);
    this.loupe.render(this.scene, this.topHeight);
    this.guide.render();
  }

  private toScreen(p: Vec2): ScreenPoint {
    const w = toWorld(p, PAPER.lift);
    const v = new THREE.Vector3(w.x, w.y, w.z).project(this.rig.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }

  private toPaper(s: ScreenPoint): Vec2 | null {
    const ndc = new THREE.Vector2((s.x / this.canvas.clientWidth) * 2 - 1, 1 - (s.y / this.canvas.clientHeight) * 2);
    this.raycaster.setFromCamera(ndc, this.rig.camera);
    const hit = this.raycaster.ray.intersectPlane(this.tablePlane, new THREE.Vector3());
    if (!hit) return null;
    return { x: hit.x / PAPER.size + 0.5, y: 0.5 - hit.z / PAPER.size };
  }

  private createWindowLight(): THREE.DirectionalLight {
    const w = ROOM.window;
    const light = new THREE.DirectionalLight(w.color, w.intensity);
    light.position.set(w.position.x, w.position.y, w.position.z);
    light.castShadow = true;
    light.shadow.mapSize.set(this.quality.shadowMapSize, this.quality.shadowMapSize);
    const cam = light.shadow.camera;
    cam.left = cam.bottom = -w.shadowExtent;
    cam.right = cam.top = w.shadowExtent;
    cam.near = 0.1;
    cam.far = 4;
    light.shadow.radius = w.shadowRadius;
    light.shadow.bias = w.shadowBias;
    light.shadow.normalBias = w.shadowNormalBias;
    return light;
  }

  private resize = (): void => {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    // Phones report a pixel ratio of 3 or more, which multiplies the fill cost for little visual gain.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality.maxPixelRatio));
    this.renderer.setSize(width, height, false);
    this.rig.camera.aspect = width / height;
    this.rig.camera.updateProjectionMatrix();
    this.rig.refit();
    this.requestRender();
  };
}
