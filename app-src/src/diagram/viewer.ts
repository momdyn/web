// The 3D view: it draws only when something has changed, so a still diagram costs nothing.
import { Box3, Color, DirectionalLight, Group, HemisphereLight, Mesh, type MeshStandardMaterial, PerspectiveCamera, Quaternion, Raycaster, Scene, Sphere, Spherical, Texture, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Triangles } from '../files/stl';
import { formula } from '../equations/formula';
import { cornersOf, framing } from './framing';
import { Kinematics, type ObjectItem, type Placement, type SceneDescription, upward } from './kinematics';
import { isDrawn, type Label, labelsOf, loadOptions, type ViewOptions } from './options';
import { put, shape } from './shapes';

const VIEW = new Vector3(0.5, 0.35, 1).normalize(); // from the side and a little above, as in the phone apps
const FIELD_OF_VIEW = 40;

export class Viewer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 1000);
  private readonly controls: OrbitControls;
  private model = new Group();
  private parts: { item: ObjectItem; object: Group; corners: Vector3[] }[] = []; // the corners are those of a box around the shape, in its own axes
  private kinematics: Kinematics | null = null;
  private pending = 0;
  private follows = true;
  private inset = 0; // how much of the foot is covered by the controls that are drawn over it
  private reach: Vector3[] = []; // the corners of what the model takes up, at times of its motion

  private options: ViewOptions = loadOptions();
  private placement: Placement | null = null;
  private labels: { label: Label; element: HTMLElement }[] = [];
  private readonly written = document.createElement('div'); // the labels, over the picture

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.written.className = 'labels';
    this.written.setAttribute('aria-hidden', 'true');
    canvas.after(this.written);
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    const sun = new DirectionalLight('#ffffff', 2.2);
    sun.position.set(2, 5, 4);
    this.camera.add(sun);
    this.scene.add(new HemisphereLight('#ffffff', '#9a9098', 2), this.camera, this.model);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches; // (the view glides to a stop)
    this.controls.addEventListener('change', () => this.redraw());
    this.controls.addEventListener('start', () => { this.follows = false; });
    canvas.addEventListener('dblclick', () => { clearTimeout(this.tap); this.showEverything(); });
    this.listenForTaps();
    canvas.addEventListener('keydown', (event) => this.key(event));
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    this.resize();
  }

  /** Told the keys of the objects under a tap, nearest first: none for a tap beside everything */
  onTap: (keys: string[]) => void = () => {};
  private tap = 0;

  private listenForTaps(): void {
    let down: { x: number; y: number; at: number } | null = null;
    this.canvas.addEventListener('pointerdown', (event) => { down = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY, at: event.timeStamp } : null; });
    this.canvas.addEventListener('pointerup', (event) => {
      if (!down || !event.isPrimary || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6 || event.timeStamp - down.at > 500) return;
      down = null;
      const box = this.canvas.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left, event.clientY - box.top];
      clearTimeout(this.tap);
      // (after the time in which a second tap would come: two of them show everything)
      this.tap = window.setTimeout(() => this.onTap(this.keysAt(x, y)), 250);
    });
  }

  private keysAt(x: number, y: number): string[] {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.camera);
    const seen = this.parts.filter(({ object }) => object.visible);
    const hits = ray.intersectObjects(seen.map(({ object }) => object), true)
      .map(({ object }) => seen.find((part) => part.object === object || part.object.getObjectById(object.id))!);
    // Small things, and thin ones, are taken too when the tap is near them
    const near = seen.map((part) => {
      const at = part.object.localToWorld(new Vector3(part.item.kind === 'vector' || part.item.kind === 'spring' ? 0.5 : 0, 0, 0)).project(this.camera);
      return { part, distance: Math.hypot(((at.x + 1) / 2) * width - x, ((1 - at.y) / 2) * height - y) };
    }).filter(({ distance }) => distance < 24).sort((a, b) => a.distance - b.distance).map(({ part }) => part);
    return [...new Set([...hits, ...near].map(({ item }) => item.key))];
  }

  /** Lights up the objects with these keys */
  highlight(keys: string[]): void {
    for (const { item, object } of this.parts) {
      object.traverse((each) => {
        if (each instanceof Mesh) (each.material as MeshStandardMaterial).emissive.set(keys.includes(item.key) ? '#7a6a20' : '#000000');
      });
    }
    this.canvas.dataset.highlighted = keys.join('|');
    this.redraw();
  }

  setBackground(color: string): void {
    this.scene.background = new Color(color);
    this.redraw();
  }

  /** Keeps the model above the foot of the view, of [height] pixels, where something else is drawn over it */
  setInset(height: number): void {
    if (height === this.inset) return;
    this.inset = height;
    this.resize();
  }

  /** Shows a model. [keepsView] leaves the camera where it is, for a model that was shown already. */
  show(description: SceneDescription, approximateSize: unknown, gravity: string | undefined, meshes?: Map<string, Triangles>, keepsView = false): void {
    const kinematics = new Kinematics(description);
    const scale = typeof approximateSize === 'number' && approximateSize > 0 && approximateSize < Infinity ? approximateSize : 1;
    this.clear();
    this.kinematics = kinematics;
    this.parts = description.objects.map((item) => {
      const object = shape(item, scale, meshes);
      const box = new Box3().setFromObject(object);
      return { item, object, corners: box.isEmpty() ? [] : cornersOf(box) };
    });
    this.model.add(...this.parts.map(({ object }) => object));
    this.labels = labelsOf(description).map((label) => {
      const element = document.createElement('span');
      element.className = `math ${label.kind}`;
      element.append(formula(label.text)); // (names come from models, and are only ever text)
      return { label, element };
    });
    this.written.replaceChildren(...this.labels.map(({ element }) => element));
    this.applyOptions();
    this.model.quaternion.copy(new Quaternion().setFromUnitVectors(upward(gravity), new Vector3(0, 1, 0)));
    this.reach = [];
    const before = this.model.scale.x;
    this.model.scale.setScalar(1);
    this.move(description.initial);
    // Drawn with a radius of one, whatever the size of the model is: the controls do not see the small moves that a small one needs
    const { radius } = new Box3().setFromPoints(this.corners()).getBoundingSphere(new Sphere());
    if (keepsView) this.model.scale.setScalar(before); // (the camera is where it was, so the model has to be as large as it was)
    else if (radius > 0 && radius < Infinity) this.model.scale.setScalar(1 / radius);
    if (keepsView) this.redraw(); else this.showEverything();
  }

  /** Moves the model to the values of its coordinates */
  move(q: ArrayLike<number>): void {
    if (!this.kinematics) return;
    const placement = this.kinematics.place(q);
    this.placement = placement;
    for (const { item, object } of this.parts) put(object, item, this.kinematics, placement);
    this.redraw();
  }

  setOptions(options: ViewOptions): void {
    this.options = options;
    this.applyOptions();
    this.redraw();
  }

  private applyOptions(): void {
    for (const { item, object } of this.parts) object.visible = isDrawn(item, this.options);
  }

  /** Where a label is, in the world: at an object, half way along one that is a line, or half way between two points */
  private place({ object, point }: Label): Vector3 | null {
    if (object !== undefined) {
      const part = this.parts[object];
      return part ? part.object.localToWorld(new Vector3(part.item.kind === 'vector' || part.item.kind === 'spring' ? 0.5 : 0, 0, 0)) : null;
    }
    const middle = this.placement?.position(point![0]).clone().add(this.placement.position(point![1])).multiplyScalar(0.5);
    return middle ? this.model.localToWorld(middle) : null;
  }

  /** Puts each label beside what it names, where that is seen */
  private write(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const taken: { x: number; y: number; width: number }[] = [];
    for (const { label, element } of this.labels) {
      // (the name of what is not shown is not written either)
      const isHidden = label.kind === 'names' && !this.parts[label.object!]?.object.visible;
      const at = this.options[label.kind] && !isHidden ? this.place(label) : null;
      const seen = at?.project(this.camera);
      element.hidden = !seen || !(Math.abs(seen.x) <= 1 && Math.abs(seen.y) <= 1 && seen.z < 1);
      if (element.hidden) continue;
      // One that would be over another goes below it: much is at the same place in a diagram
      const spot = { x: ((seen!.x + 1) / 2) * width, y: ((1 - seen!.y) / 2) * height, width: element.offsetWidth };
      while (taken.some((other) => Math.abs(other.y - spot.y) < 17 && spot.x < other.x + other.width && other.x < spot.x + spot.width)) spot.y += 17;
      taken.push(spot);
      element.style.translate = `${spot.x}px ${spot.y}px`;
    }
  }

  /** Points around everything that is drawn, where it is now */
  private corners(): Vector3[] {
    this.model.updateMatrixWorld(true);
    return this.parts.flatMap(({ object, corners }) => corners.map((corner) => corner.clone().applyMatrix4(object.matrixWorld)))
      .filter((point) => [...point].every(Number.isFinite));
  }

  /** Makes room for a motion, given as rows of coordinates. A camera that the user has moved stays where it is. */
  makeRoom(rows: ArrayLike<number>[], now: ArrayLike<number>): void {
    for (const row of rows) {
      this.move(row);
      this.reach.push(...this.corners());
    }
    this.move(now);
    if (this.follows) this.showEverything();
  }

  showEverything(): void {
    const points = [...this.reach, ...this.corners()];
    if (!points.length) return;
    const { target, distance } = framing(points, VIEW, (FIELD_OF_VIEW * Math.PI) / 360, this.camera.aspect);
    if (!(distance > 0 && distance < Infinity)) return;
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(VIEW, distance);
    this.camera.near = distance / 200;
    this.camera.far = distance * 100;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = distance / 50;
    this.controls.maxDistance = distance * 20;
    this.controls.update();
    this.follows = true;
    this.redraw();
  }

  /** Closer for a factor below one */
  zoom(factor: number): void {
    this.follows = false;
    this.camera.position.sub(this.controls.target).multiplyScalar(factor).add(this.controls.target);
    this.controls.update();
    this.redraw();
  }

  private orbit(around: number, over: number): void {
    this.follows = false;
    const at = new Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    at.theta += around;
    at.phi += over;
    this.camera.position.setFromSpherical(at.makeSafe()).add(this.controls.target);
    this.controls.update();
    this.redraw();
  }

  private key(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => this.orbit(-0.1, 0), ArrowRight: () => this.orbit(0.1, 0),
      ArrowUp: () => this.orbit(0, -0.1), ArrowDown: () => this.orbit(0, 0.1),
      '+': () => this.zoom(0.85), '=': () => this.zoom(0.85), '-': () => this.zoom(1 / 0.85), '0': () => this.showEverything(),
    };
    if (!Object.hasOwn(actions, event.key)) return;
    event.preventDefault();
    actions[event.key]!();
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas.parentElement!;
    if (!width || !height) return; // (it is hidden, and is drawn when it is shown again)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    // The camera sees the part that is free, and a strip below it
    this.camera.setViewOffset(width, Math.max(height - this.inset, height / 4), 0, 0, width, height);
    if (this.kinematics && this.follows) this.showEverything();
    this.draw(); // now, as a canvas is empty after its size has changed
  }

  private redraw(): void {
    if (!this.canvas.clientWidth) return;
    this.pending ||= requestAnimationFrame(() => {
      this.pending = 0;
      this.controls.update(); // (while the camera still glides, this asks for the next picture)
      this.draw();
    });
  }

  private draw(): void {
    if (!this.canvas.clientWidth) return;
    this.renderer.render(this.scene, this.camera);
    this.write();
    this.canvas.dataset.shown = String(this.parts.filter(({ object }) => object.visible).length);
    this.canvas.dataset.objects = String(this.parts.length); // (says what is in the picture, for the tests)
  }

  clear(): void {
    this.model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      if (object.material.map instanceof Texture) object.material.map.dispose();
      object.material.dispose();
    });
    this.model.clear();
    this.parts = [];
    this.labels = [];
    this.placement = null;
    this.written.replaceChildren();
    this.kinematics = null;
    this.redraw();
  }
}
