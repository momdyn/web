// The 3D view: it draws only when something has changed, so a still diagram costs nothing.
import { Box3, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, type Material, MeshStandardMaterial, type Object3D, PerspectiveCamera, PMREMGenerator, Quaternion, Raycaster, Scene, Sphere, Spherical, Texture, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Triangles } from '../files/stl';
import { drawAs, undraw } from './drawing';
import { chosenColor, hasOwnMaterials } from '../mesh/color';
import { ArcShape, middleOf, type Pose, poseOf } from './arcs';
import { type Arc, type Label, labelsOf, sequencesOf } from './labels';
import { place } from './layout';
import { cornersOf, framing } from './framing';
import { Kinematics, type ObjectItem, type SceneDescription, upward } from './kinematics';
import { isDrawn, loadOptions, nameOfKey, type ViewOptions } from './options';
import { colorOf, put, shape } from './shapes';
import { plainName } from '../files/modelFile';

const VIEW = new Vector3(0.5, 0.35, 1).normalize(); // from the side and a little above, as in the phone apps
const FIELD_OF_VIEW = 40;
const FLAT = 6; // of a drawing, which is nearly flat

export class Viewer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 1000);
  private readonly controls: OrbitControls;
  private model = new Group();
  private boxed = new Set<string>(); // the keys of the bodies of mesh files whose plain shapes are not there
  private parts: { item: ObjectItem; object: Group; corners: Vector3[] }[] = []; // the corners are those of a box around the shape, in its own axes
  private kinematics: Kinematics | null = null;
  private pending = 0;
  private follows = true;
  private inset = 0; // how much of the foot is covered by the controls that are drawn over it
  private reach: Vector3[] = []; // the corners of what the model takes up, at times of its motion

  private options: ViewOptions = loadOptions();
  private looks = new Map<string, Object3D | null>(); // of GLB files, by their names: null for one that cannot be had, and none while it is read
  private chosen = new Map<string, string>(); // the color that was chosen for a mesh body, by its name. Without one, a file has its own.
  private environment: Texture | null = null; // what metal mirrors
  private selected: string[] = [];
  private labels: { label: Label; element: HTMLElement; offset?: { x: number; y: number } }[] = [];
  private arcs: { arc: Arc; shape: ArcShape; pose: Pose | null }[] = [];
  private readonly sides = new Map<string, number>(); // the side of its anchor that each label is on
  private size = 1; // the approximate size of the model
  private ink = '#000000';
  private drawn = 0; // when the last picture was made
  private readonly written = document.createElement('div'); // the labels, over the picture

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.written.className = 'labels';
    this.written.setAttribute('aria-hidden', 'true');
    canvas.after(this.written);
    this.camera.fov = this.fieldOfView; // (as the style that was chosen last has it)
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

  /** Lights up the objects with these keys. In a drawing their lines change color instead. */
  highlight(keys: string[]): void {
    this.selected = keys;
    for (const { item, object } of this.parts) {
      object.traverse((each) => {
        if (each instanceof Mesh && each.material instanceof MeshStandardMaterial) each.material.emissive.set(keys.includes(item.key) ? '#7a6a20' : '#000000');
      });
    }
    this.draws();
    this.canvas.dataset.highlighted = keys.join('|');
    this.redraw();
  }

  setBackground(color: string): void {
    this.scene.background = new Color(color);
    // The text is white on a dark ground, and black on a light one, and so are the arcs
    const { r, g, b } = new Color(color);
    this.ink = r + g + b < 0.6 ? '#ffffff' : '#000000';
    this.written.style.color = this.ink;
    for (const { shape } of this.arcs) shape.color = this.ink;
    this.draws();
    this.redraw();
  }

  /** Keeps the model above the foot of the view, of [height] pixels, where something else is drawn over it */
  setInset(height: number): void {
    if (height === this.inset) return;
    this.inset = height;
    this.resize();
  }

  /** Shows a model. [keepsView] leaves the camera where it is, for a model that was shown already. */
  show(description: SceneDescription, approximateSize: unknown, gravity: string | undefined, meshes?: Map<string, Triangles>, keepsView = false, components: { type: string; args: object }[] = []): void {
    const kinematics = new Kinematics(description);
    const scale = typeof approximateSize === 'number' && approximateSize > 0 && approximateSize < Infinity ? approximateSize : 1;
    this.clear();
    this.kinematics = kinematics;
    this.selected = [];
    this.boxed = new Set(description.objects.filter((item) => item.kind === 'mesh' && !meshes?.has(plainName(item) ?? '')).map((item) => item.key));
    this.chosen = new Map(components.flatMap(({ type, args }) => {
      const { name, color: said, mesh } = args as { name?: string; color?: string; mesh?: { asset?: string; filename?: string } };
      const color = chosenColor(said, hasOwnMaterials(mesh?.asset ?? mesh?.filename));
      return type === 'body_mesh' && name && color ? [[name, color] as const] : [];
    }));
    this.parts = description.objects.map((item) => {
      const object = shape(item, scale, meshes);
      const box = new Box3().setFromObject(object);
      return { item, object, corners: box.isEmpty() ? [] : cornersOf(box) };
    });
    this.model.add(...this.parts.map(({ object }) => object));
    const { labels, arcs } = labelsOf(description, sequencesOf(components));
    this.size = scale;
    this.arcs = arcs.map((arc) => {
      const drawing = new ArcShape();
      drawing.color = this.ink;
      this.model.add(drawing.object);
      return { arc, shape: drawing, pose: null };
    });
    this.labels = labels.map((label) => {
      const element = document.createElement('span');
      element.className = label.kinds.join(' ');
      element.textContent = label.text.base; // (names come from models, and are only ever text)
      if (label.text.sub) element.append(Object.assign(document.createElement('sub'), { textContent: label.text.sub }));
      return { label, element };
    });
    this.sides.clear();
    this.written.replaceChildren(...this.labels.map(({ element }) => element));
    this.dress(this.looks);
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
    for (const { item, object } of this.parts) put(object, item, this.kinematics, placement);
    for (const each of this.arcs) each.pose = poseOf(each.arc, this.kinematics.scene, placement, q);
    this.showArcs();
    this.redraw();
  }

  /** What is known of the GLB files, for the model that is shown next */
  know(looks: Map<string, Object3D | null>): void { this.looks = looks; }

  /**
   * Gives the bodies of GLB files the shapes and materials of their files. One whose file is still being read is not shown: its plain shape
   * only says how large it is. Where the file cannot be had, the plain shape is shown, in gray unless a color was chosen.
   */
  dress(looks: Map<string, Object3D | null>): void {
    this.looks = looks;
    for (const { item, object } of this.parts) {
      if (item.kind !== 'mesh' || !item.asset?.endsWith('.glb')) continue;
      const look = looks.get(item.asset);
      object.userData.isPending = look === undefined;
      if (look === undefined || object.userData.isShaped) continue;
      const color = this.chosen.get(nameOfKey(item.key));
      if (look === null) {
        undraw(object);
        object.userData.color = color ?? 'Gray';
        object.traverse((each) => { if (each instanceof Mesh && each.material instanceof MeshStandardMaterial) each.material.color.set(colorOf(object.userData.color as string)); });
        continue;
      }
      const isPlain = Boolean(look.userData.isPlain);
      if (isPlain && !this.boxed.has(item.key)) continue;
      undraw(object);
      const plain = object.children[0];
      if (plain instanceof Mesh) { plain.geometry.dispose(); (plain.material as Material).dispose(); }
      const copy = look.clone();
      const paint = () => new MeshStandardMaterial({ color: colorOf(item.color), roughness: 0.4, metalness: 0, side: DoubleSide });
      copy.traverse((each) => { if (each instanceof Mesh) each.material = isPlain ? paint() : this.mirroring(each.material as Material, color); });
      copy.scale.multiplyScalar(typeof item.scale === 'number' && item.scale > 0 ? item.scale : 1);
      object.clear();
      object.add(new Group().add(copy));
      object.userData.isShaped = true;
      object.userData.isDressed = !isPlain;
    }
    this.applyOptions();
    this.highlight(this.selected);
  }

  /** A copy of a material of a file, which has a room to mirror: without one, metal is dull or black. A [color] that was chosen takes the place of its own. */
  private mirroring(material: Material, color?: string): Material {
    this.environment ??= new PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const copy = material.clone();
    if (copy instanceof MeshStandardMaterial) {
      copy.envMap = this.environment;
      copy.envMapIntensity = 0.6; // (the lights of the diagram are there too)
      if (color) {
        copy.color.set(colorOf(color));
        copy.map = null;
        copy.vertexColors = false;
      }
    }
    return copy;
  }

  private draws(): void {
    const paper = this.scene.background instanceof Color ? this.scene.background : new Color('#ffffff');
    const size = new Vector2(this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
    for (const { item, object } of this.parts) {
      const isBody = ['particle', 'box', 'cylinder', 'cone', 'general', 'mesh'].includes(item.kind);
      drawAs(object, this.options.drawing, isBody, { paper, ink: new Color(this.ink), size, isSelected: this.selected.includes(item.key), ...(isBody && !object.userData.isDressed && { color: new Color(colorOf((object.userData.color as string | undefined) ?? item.color)) }) });
    }
  }

  private get fieldOfView(): number { return this.options.drawing ? FLAT : FIELD_OF_VIEW; }

  /** A drawing is seen from far with a narrow view, so that the model looks as large as before */
  private aim(): void {
    const fov = this.fieldOfView;
    if (this.camera.fov === fov) return;
    const times = Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360);
    this.camera.position.sub(this.controls.target).multiplyScalar(times).add(this.controls.target);
    this.camera.fov = fov;
    this.camera.near *= times;
    this.camera.far *= times;
    this.controls.minDistance *= times;
    this.controls.maxDistance *= times;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setOptions(options: ViewOptions): void {
    this.options = options;
    this.aim();
    this.applyOptions();
    this.redraw();
  }

  private applyOptions(): void {
    for (const { item, object } of this.parts) object.visible = isDrawn(item, this.options) && !object.userData.isPending;
    this.draws();
    this.showArcs();
  }

  private showArcs(): void {
    for (const { arc, shape: drawing, pose } of this.arcs) {
      drawing.object.visible = this.options.coordinates && pose !== null;
      if (pose) drawing.show(pose, this.size * arc.size);
    }
  }

  /** Puts each label beside what it names, where that is seen */
  private write(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const shown = [];
    for (const each of this.labels) {
      const at = each.label.kinds.some((kind) => this.options[kind]) ? this.anchor(each.label) : null;
      const seen = at?.project(this.camera);
      each.element.hidden = !seen || !(Math.abs(seen.x) <= 1 && Math.abs(seen.y) <= 1 && seen.z < 1);
      if (each.element.hidden) each.offset = undefined;
      else shown.push({ each, x: ((seen!.x + 1) / 2) * width, y: ((1 - seen!.y) / 2) * height });
    }
    const centers = place(shown.map(({ each, x, y }) => ({ id: each.label.id, x, y, width: each.element.offsetWidth, height: each.element.offsetHeight })), this.sides);
    // A label that changes sides glides there: most of the way in a tenth of a second
    const now = performance.now();
    const step = this.controls.enableDamping ? 1 - Math.exp(-Math.min((now - this.drawn) / 1000, 0.1) / 0.05) : 1;
    this.drawn = now;
    let isMoving = false;
    for (const { each, x, y } of shown) {
      const center = centers.get(each.label.id)!;
      const target = { x: center.x - x, y: center.y - y };
      const offset = each.offset ?? target;
      each.offset = { x: offset.x + step * (target.x - offset.x), y: offset.y + step * (target.y - offset.y) };
      isMoving ||= Math.hypot(target.x - each.offset.x, target.y - each.offset.y) > 0.5;
      each.element.dataset.at = `${x} ${y}`;
      each.element.style.translate = `${x + each.offset.x - each.element.offsetWidth / 2}px ${y + each.offset.y - each.element.offsetHeight / 2}px`;
    }
    if (isMoving) this.redraw();
  }

  /** What a label is beside, in the world: the end of an axis, half way along a line or an arc, or where an object is. Null if that is not shown. */
  private anchor({ object, arc, along }: Label): Vector3 | null {
    if (arc !== undefined) {
      const { arc: of, pose } = this.arcs[arc]!;
      return pose ? this.model.localToWorld(middleOf(pose, this.size * of.size)) : null;
    }
    const part = this.parts[object!];
    if (!part?.object.visible) return null;
    const at = new Vector3();
    if (along !== undefined) at.setComponent(along, this.size * (part.item.point == null ? 0.4 : 0.3));
    else if (part.item.kind === 'vector' || part.item.kind === 'spring') at.x = 0.5;
    return part.object.localToWorld(at);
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
    const { target, distance } = framing(points, VIEW, (this.fieldOfView * Math.PI) / 360, this.camera.aspect);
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
    if (this.options.drawing) this.draws();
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
    this.canvas.dataset.pending = String(this.parts.filter(({ object }) => object.userData.isPending).length);
    this.canvas.dataset.dressed = String(this.parts.filter(({ object }) => object.userData.isDressed).length); // (bodies with the materials of their files)
    this.canvas.dataset.fov = String(this.camera.fov);
    this.canvas.dataset.objects = String(this.parts.length); // (says what is in the picture, for the tests)
  }

  clear(): void {
    this.parts.forEach((part) => undraw(part.object));
    this.parts.forEach((part) => part.object.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      const material = object.material as Material & { map?: unknown };
      if (material.map instanceof Texture) material.map.dispose();
      material.dispose();
    }));
    this.model.clear();
    this.parts = [];
    this.labels = [];
    for (const { shape: drawing } of this.arcs) drawing.dispose();
    this.arcs = [];
    this.written.replaceChildren();
    this.kinematics = null;
    this.redraw();
  }
}
