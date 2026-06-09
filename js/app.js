// ─────────────────────────────────────────────────────────────
// VISAGE — volumetric face atelier
// A procedural 3D head sculpted from a sphere, wearing an
// iridescent chrome skin until a face photograph is projected
// onto it. Click + drag to orbit; scroll to dolly.
// ─────────────────────────────────────────────────────────────

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ── renderer / scene / camera ───────────────────────────────

const canvas = document.getElementById("stage");

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true, // enables PNG export
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0b0a12, 0.05);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / window.innerHeight,
  0.1,
  100
);
camera.position.set(0.9, 0.35, 4.4);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// ── lighting ────────────────────────────────────────────────

const keyLight = new THREE.DirectionalLight(0xfff4ea, 2.2);
keyLight.position.set(2.4, 3.2, 2.8);
scene.add(keyLight);

const rimViolet = new THREE.PointLight(0x9d8cff, 14, 12);
rimViolet.position.set(-3.2, 1.4, -2.2);
scene.add(rimViolet);

const rimEmber = new THREE.PointLight(0xffb38a, 10, 12);
rimEmber.position.set(3.0, -0.6, -2.6);
scene.add(rimEmber);

const fill = new THREE.AmbientLight(0x33305a, 0.7);
scene.add(fill);

// ── procedural head geometry ────────────────────────────────
// Start from a high-res sphere and sculpt it with smooth
// analytic deformations: cranium, jaw taper, chin, brow,
// cheekbones and a gaussian nose.

function gauss(x, sigma) {
  return Math.exp(-(x * x) / (2 * sigma * sigma));
}

function buildHeadGeometry() {
  const geo = new THREE.SphereGeometry(1, 160, 160);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x, ny = v.y, nz = v.z;
    const front = Math.max(0, nz); // 0 at back, 1 at front pole

    let x = nx, y = ny, z = nz;

    // cranium: taller than wide, narrower side-to-side
    y *= 1.18;
    x *= 0.82;

    // jaw taper toward the chin
    const jaw = THREE.MathUtils.smoothstep(-ny, 0.05, 0.95);
    x *= 1 - 0.34 * jaw;
    z *= 1 - 0.1 * jaw * (nz > 0 ? 0.55 : 1.0);

    // rounded back of the skull
    if (nz < 0) z *= 1.06 + 0.07 * Math.max(0, ny);

    // gently flattened face plane
    if (nz > 0.15) {
      const facePlane = THREE.MathUtils.smoothstep(nz, 0.15, 0.7);
      z *= 1 - 0.06 * facePlane * gauss(ny - 0.05, 0.55);
    }

    // chin
    z += gauss(nx, 0.24) * gauss(ny + 0.86, 0.16) * front * 0.13;

    // nose
    z += gauss(nx, 0.115) * gauss(ny + 0.13, 0.15) * front * front * 0.17;

    // brow ridge
    z += gauss(ny - 0.2, 0.085) * gauss(nx, 0.42) * front * 0.038;

    // cheekbones
    z += gauss(Math.abs(nx) - 0.46, 0.16) * gauss(ny + 0.06, 0.18) * front * 0.032;

    // eye sockets (very subtle)
    z -= gauss(Math.abs(nx) - 0.3, 0.12) * gauss(ny - 0.08, 0.09) * front * 0.025;

    pos.setXYZ(i, x, y, z);

    // planar UV projection from the front — this is what lets an
    // uploaded photograph land on the face like a projection-mapped bust
    uv.setXY(
      i,
      THREE.MathUtils.clamp(0.5 + x / 1.18, 0, 1),
      THREE.MathUtils.clamp(0.5 + (y - 0.02) / 1.62, 0, 1)
    );
  }

  geo.computeVertexNormals();
  return geo;
}

// ── materials ───────────────────────────────────────────────
// One physical material does double duty: iridescent chrome by
// default, and — once a photo is uploaded — it blends the texture
// in only where the surface faces forward (object-space normal z),
// so the photo wraps the face and fades out around the sides.

const faceUniforms = {
  uFaceOpacity: { value: 0 },
};

const headMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x141221,
  metalness: 0.92,
  roughness: 0.24,
  clearcoat: 1.0,
  clearcoatRoughness: 0.18,
  iridescence: 1.0,
  iridescenceIOR: 1.6,
  iridescenceThicknessRange: [120, 480],
  envMapIntensity: 1.3,
});

headMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uFaceOpacity = faceUniforms.uFaceOpacity;

  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nvarying float vFaceBlend;"
    )
    .replace(
      "#include <beginnormal_vertex>",
      "#include <beginnormal_vertex>\nvFaceBlend = normalize(objectNormal).z;"
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      "#include <common>\nvarying float vFaceBlend;\nuniform float uFaceOpacity;"
    )
    .replace(
      "#include <map_fragment>",
      `
      #ifdef USE_MAP
        vec4 faceTexel = texture2D( map, vMapUv );
        float facing = smoothstep( 0.08, 0.55, vFaceBlend );
        diffuseColor.rgb = mix( diffuseColor.rgb, faceTexel.rgb, facing * uFaceOpacity );
      #endif
      `
    );
};

// When a photo is mapped we soften the chrome so skin tones read true.
function setSkinMode(hasFace) {
  headMaterial.metalness = hasFace ? 0.12 : 0.92;
  headMaterial.roughness = hasFace ? 0.5 : 0.24;
  headMaterial.iridescence = hasFace ? 0.25 : 1.0;
  headMaterial.color.set(hasFace ? 0x6a6276 : 0x141221);
  headMaterial.envMapIntensity = hasFace ? 0.7 : 1.3;
}

// ── assemble the bust ───────────────────────────────────────

const bust = new THREE.Group();
scene.add(bust);

const headGeo = buildHeadGeometry();
const head = new THREE.Mesh(headGeo, headMaterial);
bust.add(head);

// ears — small squashed spheres sharing the head material
const earGeo = new THREE.SphereGeometry(1, 32, 32);
for (const side of [-1, 1]) {
  const ear = new THREE.Mesh(earGeo, headMaterial);
  ear.scale.set(0.09, 0.19, 0.07);
  ear.position.set(side * 0.78, -0.06, -0.08);
  ear.rotation.y = side * 0.25;
  bust.add(ear);
}

// neck
const neck = new THREE.Mesh(
  new THREE.CylinderGeometry(0.3, 0.42, 0.85, 48, 1, true),
  headMaterial
);
neck.position.y = -1.28;
bust.add(neck);

// pedestal — dark glass plinth
const pedestal = new THREE.Mesh(
  new THREE.CylinderGeometry(0.78, 0.95, 0.34, 72),
  new THREE.MeshPhysicalMaterial({
    color: 0x0e0c1b,
    metalness: 0.4,
    roughness: 0.18,
    clearcoat: 1,
    envMapIntensity: 0.9,
  })
);
pedestal.position.y = -1.86;
bust.add(pedestal);

const pedestalRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.86, 0.006, 12, 120),
  new THREE.MeshBasicMaterial({ color: 0x9d8cff, transparent: true, opacity: 0.65 })
);
pedestalRing.rotation.x = Math.PI / 2;
pedestalRing.position.y = -1.68;
bust.add(pedestalRing);

bust.position.y = 0.25;

// ── scan ring (signature moment on upload) ──────────────────

const scanRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.32, 0.012, 16, 140),
  new THREE.MeshBasicMaterial({
    color: 0xffb38a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
scanRing.rotation.x = Math.PI / 2;
scene.add(scanRing);

const scanGlow = new THREE.Mesh(
  new THREE.CylinderGeometry(1.32, 1.32, 0.07, 96, 1, true),
  new THREE.MeshBasicMaterial({
    color: 0x9d8cff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
);
scene.add(scanGlow);

let scanT = -1; // -1 idle, else 0..1 progress

// ── ambient particles ───────────────────────────────────────

const PARTICLES = 420;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PARTICLES * 3);
const pSeed = new Float32Array(PARTICLES);
for (let i = 0; i < PARTICLES; i++) {
  const r = 3 + Math.random() * 6;
  const a = Math.random() * Math.PI * 2;
  pPos[i * 3] = Math.cos(a) * r;
  pPos[i * 3 + 1] = (Math.random() - 0.4) * 6;
  pPos[i * 3 + 2] = Math.sin(a) * r;
  pSeed[i] = Math.random() * Math.PI * 2;
}
pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));

const particles = new THREE.Points(
  pGeo,
  new THREE.PointsMaterial({
    color: 0x9d8cff,
    size: 0.02,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  })
);
scene.add(particles);

// faint floor grid
const grid = new THREE.PolarGridHelper(7, 24, 10, 80, 0x2b2742, 0x1c1933);
grid.position.y = -2.03;
grid.material.transparent = true;
grid.material.opacity = 0.5;
scene.add(grid);

// ── controls ────────────────────────────────────────────────

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 2.2;
controls.maxDistance = 8;
controls.minPolarAngle = 0.4;
controls.maxPolarAngle = Math.PI - 0.5;
controls.autoRotate = !REDUCED_MOTION;
controls.autoRotateSpeed = 0.7;

let idleTimer = null;
function wake() {
  controls.autoRotate = false;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!REDUCED_MOTION) controls.autoRotate = true;
  }, 4500);
}
controls.addEventListener("start", wake);

// ── face upload pipeline ────────────────────────────────────

const fileInput = document.getElementById("file-input");
const uploadBtn = document.getElementById("upload-btn");
const clearBtn = document.getElementById("clear-btn");
const exportBtn = document.getElementById("export-btn");
const tune = document.getElementById("tune");
const faceScale = document.getElementById("face-scale");
const faceShift = document.getElementById("face-shift");
const dropzone = document.getElementById("dropzone");
const tSpec = document.getElementById("t-spec");

let faceTexture = null;
let faceOpacityTarget = 0;

function applyTextureTransform() {
  if (!faceTexture) return;
  const s = parseFloat(faceScale.value);
  faceTexture.center.set(0.5, 0.5);
  faceTexture.repeat.set(1 / s, 1 / s);
  faceTexture.offset.set(0, -parseFloat(faceShift.value));
}

function loadFaceFromFile(file) {
  if (!file || !file.type.startsWith("image/")) return;

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;

    if (faceTexture) faceTexture.dispose();
    faceTexture = tex;

    headMaterial.map = tex;
    headMaterial.needsUpdate = true;
    setSkinMode(true);
    applyTextureTransform();

    // choreography: scan sweep, then the face fades in behind it
    faceUniforms.uFaceOpacity.value = 0;
    faceOpacityTarget = 1;
    scanT = 0;

    clearBtn.classList.remove("hidden");
    tune.classList.remove("hidden");
    tSpec.textContent = "MAPPED";
    tSpec.classList.add("lit");

    URL.revokeObjectURL(url);
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

function clearFace() {
  faceOpacityTarget = 0;
  setTimeout(() => {
    headMaterial.map = null;
    headMaterial.needsUpdate = true;
    setSkinMode(false);
    if (faceTexture) {
      faceTexture.dispose();
      faceTexture = null;
    }
  }, 650);
  clearBtn.classList.add("hidden");
  tune.classList.add("hidden");
  tSpec.textContent = "NONE";
  tSpec.classList.remove("lit");
}

uploadBtn.addEventListener("click", () => fileInput.click());
clearBtn.addEventListener("click", clearFace);
fileInput.addEventListener("change", (e) => {
  loadFaceFromFile(e.target.files[0]);
  fileInput.value = "";
});
faceScale.addEventListener("input", applyTextureTransform);
faceShift.addEventListener("input", applyTextureTransform);

// drag & drop anywhere
let dragDepth = 0;
window.addEventListener("dragenter", (e) => {
  e.preventDefault();
  dragDepth++;
  dropzone.classList.add("active");
});
window.addEventListener("dragleave", (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropzone.classList.remove("active");
});
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropzone.classList.remove("active");
  loadFaceFromFile(e.dataTransfer.files[0]);
});

// PNG export
exportBtn.addEventListener("click", () => {
  renderer.render(scene, camera);
  const link = document.createElement("a");
  link.download = "visage-bust.png";
  link.href = renderer.domElement.toDataURL("image/png");
  link.click();
});

// ── telemetry ───────────────────────────────────────────────

const tAz = document.getElementById("t-az");
const tPol = document.getElementById("t-pol");
const tVerts = document.getElementById("t-verts");
const tFps = document.getElementById("t-fps");
tVerts.textContent = headGeo.attributes.position.count.toLocaleString();

let frames = 0;
let fpsClock = performance.now();

// ── render loop ─────────────────────────────────────────────

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  controls.update();

  // particles drift
  if (!REDUCED_MOTION) {
    particles.rotation.y = t * 0.02;
    const arr = pGeo.attributes.position.array;
    for (let i = 0; i < PARTICLES; i++) {
      arr[i * 3 + 1] += Math.sin(t * 0.6 + pSeed[i]) * 0.0009;
    }
    pGeo.attributes.position.needsUpdate = true;
  }

  // pedestal ring pulse
  pedestalRing.material.opacity = 0.45 + Math.sin(t * 1.4) * 0.2;

  // face texture fade
  const fo = faceUniforms.uFaceOpacity;
  fo.value += (faceOpacityTarget - fo.value) * Math.min(1, dt * 3.2);

  // scan sweep choreography
  if (scanT >= 0) {
    scanT += dt * 0.55;
    const y = THREE.MathUtils.lerp(-1.7, 1.8, THREE.MathUtils.smoothstep(scanT, 0, 1));
    scanRing.position.y = y;
    scanGlow.position.y = y;
    const fade = Math.sin(Math.min(scanT, 1) * Math.PI);
    scanRing.material.opacity = fade * 0.9;
    scanGlow.material.opacity = fade * 0.16;
    scanRing.rotation.z += dt * 2.2;
    if (scanT >= 1.05) {
      scanT = -1;
      scanRing.material.opacity = 0;
      scanGlow.material.opacity = 0;
    }
  }

  // telemetry
  tAz.textContent = THREE.MathUtils.radToDeg(controls.getAzimuthalAngle()).toFixed(2) + "°";
  tPol.textContent = THREE.MathUtils.radToDeg(controls.getPolarAngle()).toFixed(2) + "°";
  frames++;
  const now = performance.now();
  if (now - fpsClock >= 1000) {
    tFps.textContent = frames + " fps";
    frames = 0;
    fpsClock = now;
  }

  renderer.render(scene, camera);
}

animate();

// ── resize ──────────────────────────────────────────────────

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
