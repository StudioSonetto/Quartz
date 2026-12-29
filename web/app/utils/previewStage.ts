import {
  AmbientLight,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  GLSL3,
  HalfFloatType,
  IcosahedronGeometry,
  LoadingManager,
  Mesh,
  MeshStandardMaterial,
  NoToneMapping,
  PerspectiveCamera,
  RawShaderMaterial,
  Scene,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

import type { Object3D } from "three";

export type PreviewStage = ReturnType<typeof createPreviewStage>;

const SHADER_RESOLUTION = 640;

export type PreviewLight = "studio" | "soft" | "dark";

const LIGHTS: Record<
  PreviewLight,
  { ambient: number; key: number; position: [number, number, number] }
> = {
  studio: { ambient: 0.6, key: 1.6, position: [1, 2, 3] },
  soft: { ambient: 2, key: 0.4, position: [0, 3, 2] },
  dark: { ambient: 0.05, key: 4, position: [-3, 1, -1] },
};

const gltf = (manager: LoadingManager) =>
  new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);

const modelLoaders = {
  fbx: (manager: LoadingManager) => new FBXLoader(manager),
  glb: gltf,
  gltf,
  obj: (manager: LoadingManager) => new OBJLoader(manager),
  stl: (manager: LoadingManager) => new STLLoader(manager),
};

export async function loadPreviewModel({ name, url }: Asset) {
  const extension = name.split(".").pop()!.toLowerCase();
  const manager = new LoadingManager();
  const allLoaded = new Promise<void>((done) => (manager.onLoad = done));
  const loader = modelLoaders[extension as keyof typeof modelLoaders](manager);

  manager.itemStart(url);
  const data: any = await loader.loadAsync(url);
  manager.itemEnd(url);

  await allLoaded;

  const object: Object3D =
    data instanceof BufferGeometry
      ? new Mesh(data, new MeshStandardMaterial({ color: "#d4d4d4" }))
      : (data.scene ?? data);

  object.position.set(0, 0, 0);
  object.scale.set(1, 1, 1);

  const box = new Box3().setFromObject(object);
  const fit = 1 / Math.max(...box.getSize(new Vector3()).toArray());

  if (!(fit > 0 && fit < Infinity)) return object;

  object.scale.setScalar(fit);
  object.position.copy(box.getCenter(new Vector3())).multiplyScalar(-fit);

  return object;
}

export function freePreviewModel(object: Object3D) {
  object.traverse((child) => {
    if (!("geometry" in child && "material" in child)) return;

    const { geometry, material } = child as Mesh;

    geometry.dispose();

    for (const surface of [material].flat()) {
      for (const value of Object.values(surface))
        if (value instanceof Texture) value.dispose();

      surface.dispose();
    }
  });
}

export function createPreviewStage(size: number, canvas?: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  const gl = renderer.getContext() as WebGL2RenderingContext;

  renderer.toneMapping = NoToneMapping;
  renderer.setSize(size, size, false);

  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 100);
  const ambientLight = new AmbientLight();
  const keyLight = new DirectionalLight();

  const sample = new Mesh(
    new IcosahedronGeometry(0.65, 0),
    new MeshStandardMaterial({
      color: "#8fb0c7",
      roughness: 0.4,
      flatShading: true,
    }),
  );

  scene.background = new Color("#0f0f0f");
  sample.rotation.set(0.4, 0.5, 0.2);
  camera.position.z = 2.5;
  scene.add(ambientLight, keyLight);
  setLight("studio");

  let shown: Object3D | undefined;
  let composer: EffectComposer | undefined;
  let material: RawShaderMaterial | undefined;

  function setLight(name: PreviewLight) {
    const light = LIGHTS[name];

    ambientLight.intensity = light.ambient;
    keyLight.intensity = light.key;
    keyLight.position.set(...light.position);
  }

  function setObject(object: Object3D = sample) {
    if (object === shown) return;

    if (shown) scene.remove(shown);
    if (shown && shown !== sample) freePreviewModel(shown);

    shown = object;
    scene.add(shown);
  }

  function setShader(source?: string) {
    composer?.passes.forEach((pass) => pass.dispose());
    composer?.dispose();
    composer = material = undefined;

    const checkedShader =
      source === undefined ? undefined : getShaderPreview()?.check(source, gl);
    const program = checkedShader?.program;

    if (!program) return checkedShader;

    material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: program.vertex,
      fragmentShader: program.fragment,
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uResolution: {
          value: new Vector2(SHADER_RESOLUTION, SHADER_RESOLUTION),
        },
      },
    });

    composer = new EffectComposer(
      renderer,
      new WebGLRenderTarget(size, size, { type: HalfFloatType, samples: 4 }),
    );

    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new ShaderPass(material));
    composer.addPass(new OutputPass());

    return checkedShader;
  }

  function draw(time: number) {
    if (material) material.uniforms.uTime!.value = time;

    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function dispose() {
    setShader();
    setObject();
    freePreviewModel(sample);
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    canvas: renderer.domElement,
    camera,
    gl,
    setLight,
    setObject,
    setShader,
    draw,
    dispose,
  };
}
