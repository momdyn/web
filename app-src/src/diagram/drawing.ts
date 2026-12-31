// The diagram as a drawing, as in the iPhone app: surfaces are the color of the paper, and hide what is behind them; the edges where faces
// meet at an angle, and the outline of what is round, are lines in the color of the body.
import { BackSide, BufferGeometry, Color, EdgesGeometry, type Group, Mesh, MeshBasicMaterial, type Material, ShaderMaterial, SRGBColorSpace, Vector2 } from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const WIDTH = 1.5; // of a line, in pixels
const SHARP = 30; // faces that meet at more than this many degrees have an edge between them
const NEAR = 0.2; // of 0 to 1: a color that differs from the paper by no more than this in any channel would not be seen on it

/** Compared as the screen shows the colors (sRGB), and not in linear light, where the light ones all seem far apart */
function isNear(color: Color, paper: Color): boolean {
  const [a, b] = [color, paper].map((each) => each.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace));
  return Math.max(Math.abs(a!.r - b!.r), Math.abs(a!.g - b!.g), Math.abs(a!.b - b!.b)) <= NEAR;
}

/** The back of a shape, swollen by a line's width on the screen: what shows around it is its outline */
const outlineMaterial = () => new ShaderMaterial({
  side: BackSide,
  uniforms: { color: { value: new Color() }, size: { value: new Vector2(1, 1) }, width: { value: WIDTH } },
  vertexShader: `uniform vec2 size; uniform float width;
    void main() {
      vec4 at = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec4 along = projectionMatrix * modelViewMatrix * vec4(position + normal * 0.0001, 1.0);
      vec2 away = (along.xy / along.w - at.xy / at.w) * size;
      if (dot(away, away) > 0.0) at.xy += normalize(away) * width * 2.0 / size * at.w;
      gl_Position = at;
    }`,
  fragmentShader: `uniform vec3 color;
    void main() { gl_FragColor = vec4(color, 1.0); 
    #include <colorspace_fragment>
    }`,
});

const bodies = new WeakMap<BufferGeometry, { edges: LineSegmentsGeometry; smooth: BufferGeometry }>();
/** The edges of a shape, and the shape with one corner where several faces meet, found once */
function linesOf(geometry: BufferGeometry) {
  let found = bodies.get(geometry);
  if (!found) {
    const edges = new EdgesGeometry(geometry, SHARP);
    const bare = new BufferGeometry().setAttribute('position', geometry.getAttribute('position'));
    if (geometry.index) bare.setIndex(geometry.index);
    const smooth = mergeVertices(bare);
    smooth.computeVertexNormals();
    found = { edges: new LineSegmentsGeometry().fromEdgesGeometry(edges), smooth };
    edges.dispose();
    bodies.set(geometry, found);
  }
  return found;
}

interface Drawn { surface: Mesh; lit: Material | Material[]; flat: MeshBasicMaterial; lines: LineSegments2 | null; outline: Mesh<BufferGeometry, ShaderMaterial> | null; color: Color; isTextured: boolean }
const drawn = new WeakMap<Mesh, Drawn>();

/** [color]: that of a body, which its lines have, whatever it is lit with */
export interface Style { paper: Color; ink: Color; size: Vector2; isSelected: boolean; color?: Color }

/** Draws what a group holds as lines, or lit as it was made. [isBody]: it has edges and an outline; else it is filled with its color. */
export function drawAs(group: Group, isDrawing: boolean, isBody: boolean, { paper, ink, size, isSelected, color }: Style): void {
  const meshes: Mesh[] = [];
  group.traverse((each) => { if (each instanceof Mesh && !each.userData.isLine) meshes.push(each); });
  for (const surface of meshes) {
    let mine = drawn.get(surface);
    if (!isDrawing) {
      if (!mine) continue;
      surface.material = mine.lit;
      for (const line of [mine.lines, mine.outline]) if (line) line.visible = false;
      continue;
    }
    if (!mine) {
      const lit = surface.material;
      const first = (Array.isArray(lit) ? lit[0]! : lit) as Material & { color?: Color; map?: { isCanvasTexture?: boolean } | null };
      mine = { surface, lit, color: first.color?.clone() ?? ink.clone(), isTextured: Boolean(first.map && !first.map.isCanvasTexture), lines: null, outline: null,
        flat: new MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: (first as Material).side }) };
      if (isBody) {
        const { edges, smooth } = linesOf(surface.geometry);
        mine.lines = new LineSegments2(edges, new LineMaterial({ linewidth: WIDTH }));
        mine.outline = new Mesh(smooth, outlineMaterial());
        for (const line of [mine.lines, mine.outline]) {
          line.userData.isLine = true;
          line.raycast = () => {}; // (a tap is on the surface)
          surface.add(line);
        }
      }
      drawn.set(surface, mine);
    }
    // Its own color, or that of the text where it has a picture for a color, or would not show on the paper
    const own = color ?? mine.color;
    const isLost = (!color && mine.isTextured) || isNear(own, paper);
    const line = isSelected ? new Color(own.getHexString() === 'ff9800' ? ink : '#ff9800') : isLost ? ink : own;
    surface.material = mine.flat;
    // (the pattern of a center of mass keeps its quarters; what is not a body is a line itself)
    mine.flat.map = (((Array.isArray(mine.lit) ? mine.lit[0] : mine.lit) as MeshBasicMaterial).map as { isCanvasTexture?: boolean } | null)?.isCanvasTexture ? (mine.lit as MeshBasicMaterial).map : null;
    mine.flat.color.copy(isBody ? (mine.flat.map ? new Color('#ffffff') : paper) : line);
    mine.flat.needsUpdate = true;
    if (mine.lines) {
      mine.lines.visible = true;
      const material = mine.lines.material as LineMaterial;
      material.color.copy(line);
      material.resolution.copy(size);
      material.linewidth = isSelected ? 2 * WIDTH : WIDTH;
    }
    if (mine.outline) {
      mine.outline.visible = true;
      mine.outline.material.uniforms.color!.value.copy(line);
      mine.outline.material.uniforms.size!.value.copy(size);
      mine.outline.material.uniforms.width!.value = isSelected ? 2 * WIDTH : WIDTH;
    }
  }
}

/** Frees what was made for the drawing of a group, and gives its surfaces back as they were made */
export function undraw(group: Group): void {
  group.traverse((each) => {
    const mine = each instanceof Mesh ? drawn.get(each) : undefined;
    if (!mine) return;
    mine.surface.material = mine.lit;
    mine.flat.dispose();
    for (const line of [mine.lines, mine.outline]) {
      if (!line) continue;
      (line.material as Material).dispose();
      line.removeFromParent();
    }
    drawn.delete(mine.surface);
  });
}
