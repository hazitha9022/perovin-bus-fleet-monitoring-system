import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useMap, useMapEvents } from 'react-leaflet';
import type { Bus, Route } from '../../types/bustrack';
import { useBusStore } from '../../store/useBusStore';
import { roadVehicleEngine } from '../../engine/roadVehicleEngine';
import { interpolateAlongPolyline, lerp } from '../../utils/geo';

interface LoadedCoachAsset {
  prototype: THREE.Group;
  lengthMeters: number;
  widthMeters: number;
  heightMeters: number;
}

let coachAssetPromise: Promise<LoadedCoachAsset> | null = null;

function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 128, 16, 64, 128, 60);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.62)');
    grad.addColorStop(0.58, 'rgba(15, 23, 42, 0.26)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a 360° symmetric Z-up studio environment cubemap for WebGL PMREM reflections
 * so the coach exterior paint, glass, and metallic rims reflect realistic sky/horizon
 * highlights uniformly regardless of vehicle compass heading.
 */
function buildZUpStudioEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const disposables: Array<{ dispose: () => void }> = [];

  const domeGeo = new THREE.SphereGeometry(28, 32, 20);
  const posAttr = domeGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const zenith = new THREE.Color('#ffffff');
  const horizonSky = new THREE.Color('#dbe4ee');
  const horizonGround = new THREE.Color('#8a96a8');
  const nadir = new THREE.Color('#475569');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const zNorm = posAttr.getZ(i) / 28;
    if (zNorm >= 0) {
      tmpColor.lerpColors(horizonSky, zenith, Math.pow(zNorm, 0.65));
    } else {
      tmpColor.lerpColors(horizonGround, nadir, Math.pow(-zNorm, 0.75));
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeGeo, domeMat);

  // Overhead daylight softbox (+Z) for crisp roof & windshield contour definition
  const softboxGeo = new THREE.PlaneGeometry(18, 18);
  const softboxMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
  });
  const overhead = new THREE.Mesh(softboxGeo, softboxMat);
  overhead.position.set(0, 0, 20);
  envScene.add(overhead);
  disposables.push(softboxGeo, softboxMat);

  // Symmetric 4-cardinal horizon reflection bands at +X, -X, +Y, -Y
  const stripGeo = new THREE.PlaneGeometry(24, 5.5);
  const stripMat = new THREE.MeshBasicMaterial({
    color: '#f8fafc',
    side: THREE.DoubleSide,
  });
  const cardinals: Array<{ pos: [number, number, number]; rotZ: number }> = [
    { pos: [0, -21, 3.5], rotZ: 0 },
    { pos: [0, 21, 3.5], rotZ: 0 },
    { pos: [21, 0, 3.5], rotZ: Math.PI / 2 },
    { pos: [-21, 0, 3.5], rotZ: Math.PI / 2 },
  ];
  for (const card of cardinals) {
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(...card.pos);
    strip.rotation.x = Math.PI / 2;
    strip.rotation.z = card.rotZ;
    envScene.add(strip);
  }
  disposables.push(stripGeo, stripMat);

  const envRt = pmrem.fromScene(envScene, 0.03);
  for (const item of disposables) {
    item.dispose();
  }
  pmrem.dispose();
  return envRt;
}

interface RedPaintSpec {
  hex: string;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
}

const EXTERIOR_RED_PAINT_SPECS: Record<string, RedPaintSpec> = {
  red: {
    hex: '#D8223A',
    roughness: 0.34,
    clearcoat: 0.56,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.32,
  },
  roof: {
    hex: '#D11A32',
    roughness: 0.36,
    clearcoat: 0.52,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.30,
  },
  scarlet: {
    hex: '#DC243C',
    roughness: 0.32,
    clearcoat: 0.58,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.32,
  },
  reddeep: {
    hex: '#C9162F',
    roughness: 0.36,
    clearcoat: 0.50,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.28,
  },
  redbright: {
    hex: '#DB243C',
    roughness: 0.32,
    clearcoat: 0.58,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.32,
  },
};

/**
 * Upgrades exterior body panels to calibrated #C8102E deep automotive red enamel
 * while preserving authentic glass, tire rubber, metal rims, lights, and logos.
 */
function enhanceCoachMaterial(
  srcMat: THREE.Material,
  cache: Map<string, THREE.Material>
): THREE.Material {
  const matName = srcMat.name || '';
  const cached = cache.get(matName);
  if (cached) return cached;

  const paintSpec = EXTERIOR_RED_PAINT_SPECS[matName];
  if (paintSpec) {
    const paintMat = new THREE.MeshPhysicalMaterial({
      name: matName,
      color: new THREE.Color(paintSpec.hex),
      roughness: paintSpec.roughness,
      metalness: 0.05,
      clearcoat: paintSpec.clearcoat,
      clearcoatRoughness: paintSpec.clearcoatRoughness,
      envMapIntensity: paintSpec.envMapIntensity,
      side: THREE.DoubleSide,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      depthTest: true,
    });
    srcMat.dispose();
    cache.set(matName, paintMat);
    return paintMat;
  }

  const std = srcMat as THREE.MeshStandardMaterial;

  if (matName === 'glass' || matName === 'glass_light') {
    const glassMat = new THREE.MeshPhysicalMaterial({
      name: matName,
      color: new THREE.Color(matName === 'glass' ? '#132638' : '#1d3347'),
      roughness: matName === 'glass' ? 0.11 : 0.13,
      metalness: 0.18,
      clearcoat: 0.90,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.88,
      side: THREE.DoubleSide,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      depthTest: true,
    });
    srcMat.dispose();
    cache.set(matName, glassMat);
    return glassMat;
  }

  if (matName === 'Original Leyland logo') {
    std.transparent = true;
    std.alphaTest = 0.12;
    std.depthWrite = true;
    std.polygonOffset = true;
    std.polygonOffsetFactor = -2;
    std.polygonOffsetUnits = -2;
    std.roughness = 0.42;
    std.metalness = 0.05;
    std.envMapIntensity = 0.25;
    std.needsUpdate = true;
    cache.set(matName, std);
    return std;
  }

  // Ensure non-body opaque components stay crisp with calibrated PBR response
  std.transparent = false;
  std.opacity = 1;
  std.depthWrite = true;
  std.depthTest = true;

  switch (matName) {
    case 'tread':
    case 'rubber':
    case 'undercarriage':
      std.color.set(matName === 'tread' ? '#181c22' : '#12151a');
      std.roughness = 0.92;
      std.metalness = 0.02;
      std.envMapIntensity = 0.12;
      break;
    case 'chrome':
      std.color.set('#cdd6de');
      std.roughness = 0.18;
      std.metalness = 0.88;
      std.envMapIntensity = 0.72;
      break;
    case 'brushed':
      std.color.set('#b8c2cc');
      std.roughness = 0.30;
      std.metalness = 0.72;
      std.envMapIntensity = 0.55;
      break;
    case 'silver':
      std.color.set('#8b95a1');
      std.roughness = 0.36;
      std.metalness = 0.68;
      std.envMapIntensity = 0.50;
      break;
    case 'rimdark':
      std.color.set('#333c47');
      std.roughness = 0.34;
      std.metalness = 0.65;
      std.envMapIntensity = 0.45;
      break;
    case 'grill':
      std.color.set('#272e38');
      std.roughness = 0.62;
      std.metalness = 0.45;
      std.envMapIntensity = 0.32;
      break;
    case 'black':
      std.color.set('#181c24');
      std.roughness = 0.48;
      std.metalness = 0.15;
      std.envMapIntensity = 0.28;
      break;
    case 'trim':
      std.color.set('#2a303b');
      std.roughness = 0.46;
      std.metalness = 0.30;
      std.envMapIntensity = 0.32;
      break;
    case 'headlight':
      std.color.set('#fffdf5');
      std.emissive.set('#fef3c7');
      std.emissiveIntensity = 0.85;
      std.roughness = 0.12;
      std.envMapIntensity = 0.45;
      break;
    case 'brakelight':
      std.color.set('#ef4444');
      std.emissive.set('#dc2626');
      std.emissiveIntensity = 0.65;
      std.roughness = 0.22;
      std.envMapIntensity = 0.35;
      break;
    case 'amber':
      std.color.set('#f59e0b');
      std.emissive.set('#d97706');
      std.emissiveIntensity = 0.55;
      std.roughness = 0.24;
      std.envMapIntensity = 0.35;
      break;
    default:
      std.envMapIntensity = 0.25;
      break;
  }

  std.needsUpdate = true;
  cache.set(matName, std);
  return std;
}

/**
 * Loads the exact user-uploaded .glb asset once cleanly, computes missing 3D vertex normals,
 * upgrades body materials to rich deep automotive red (#C8102E), seats tires flush at Z = 0,
 * and aligns the front face (-X in CAD) to +Y (Compass North).
 */
function loadUploadedCoachGLB(): Promise<LoadedCoachAsset> {
  if (coachAssetPromise) return coachAssetPromise;

  coachAssetPromise = new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.load(
      '/models/leyland-red-coach.glb?v=3',
      (gltf) => {
        const raw = gltf.scene;
        raw.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(raw);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const materialCache = new Map<string, THREE.Material>();

        raw.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.frustumCulled = false;

            // Compute smooth 3D surface normals (the CAD export ships positions only)
            if (mesh.geometry && !mesh.geometry.attributes.normal) {
              mesh.geometry.computeVertexNormals();
            }

            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) =>
                enhanceCoachMaterial(m, materialCache)
              );
            } else if (mesh.material) {
              mesh.material = enhanceCoachMaterial(mesh.material, materialCache);
            }
          }
        });

        // 1. Center XY over origin and ground lowest tire tread strictly on Z = 0
        const grounded = new THREE.Group();
        raw.position.set(-center.x, -center.y, -box.min.z);
        grounded.add(raw);

        // 2. Align raw -X front nose onto +Y (North on screen) around +Z up axis
        const aligned = new THREE.Group();
        grounded.rotation.z = -Math.PI / 2;
        aligned.add(grounded);

        // Length in GLB spans raw X -> aligned Y
        resolve({
          prototype: aligned,
          lengthMeters: size.x || 11.97,
          widthMeters: size.y || 2.8,
          heightMeters: size.z || 3.52,
        });
      },
      undefined,
      (err) => {
        coachAssetPromise = null;
        reject(err);
      }
    );
  });

  return coachAssetPromise;
}

/**
 * Returns clean readable scale (pixels per meter) smoothly adapted across Leaflet zoom 7..18.
 * Scales down smoothly at island-wide zoom so buses render separately along corridors instead of bunching.
 */
function computeScaleForZoom(zoom: number, lengthMeters: number): number {
  let targetPxLength: number;
  if (zoom <= 9.5) {
    // ~11px at zoom 7, ~14px at zoom 8 (island view), ~17.5px at zoom 9.5
    targetPxLength = Math.max(10, 10 + (zoom - 6.5) * 2.5);
  } else if (zoom <= 14.5) {
    // ~17.5px at zoom 9.5 up to ~30px along highway corridors (zoom 12–14)
    targetPxLength = 17.5 + (zoom - 9.5) * 2.5;
  } else {
    // ~30px up to ~51px on street-level roads (zoom 15–18)
    targetPxLength = Math.min(54, 30 + (zoom - 14.5) * 6.0);
  }
  return targetPxLength / Math.max(1, lengthMeters);
}

interface ThreeBusLayerProps {
  buses: Bus[];
  routesMap: Record<string, Route>;
  selectedBusId: string | null;
  followBusId: string | null;
  playbackActive: boolean;
  playbackBusData?: {
    id: string;
    numberPlate: string;
    speedKmh: number;
    lat: number;
    lng: number;
    heading: number;
    progress: number;
    route?: Route;
  } | null;
  onToggleSelectBus: (busId: string) => void;
  onDeselectAll: () => void;
}

function computeCalloutAnchor(
  pt: { x: number; y: number },
  headingDeg: number,
  scale: number,
  asset: LoadedCoachAsset
): { screenX: number; screenY: number } {
  const rad = THREE.MathUtils.degToRad(headingDeg);
  const roofUpExtend =
    (Math.abs(Math.cos(rad)) * (asset.lengthMeters * 0.5) +
      Math.abs(Math.sin(rad)) * (asset.widthMeters * 0.5)) *
    scale;
  return {
    screenX: pt.x + OBLIQUE_KX * asset.heightMeters * scale * 0.45,
    screenY:
      pt.y - OBLIQUE_KY * asset.heightMeters * scale * 1.05 - roofUpExtend * 0.58,
  };
}

const OBLIQUE_KX = 0.32;
const OBLIQUE_KY = 0.78;
const CAM_Z = 320;

function updateObliqueOrthoCamera(
  camera: THREE.OrthographicCamera,
  width: number,
  height: number
) {
  camera.left = -width / 2;
  camera.right = width / 2;
  camera.top = height / 2;
  camera.bottom = -height / 2;
  camera.near = -450;
  camera.far = 450;
  camera.position.set(0, 0, CAM_Z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  // Shear +Z elevation obliquely while keeping Z_world = 0 pinned at 0.00px error on the map road
  const e = camera.projectionMatrix.elements;
  e[8] += (2 * OBLIQUE_KX) / Math.max(1, width);
  e[9] += (2 * OBLIQUE_KY) / Math.max(1, height);
  e[12] += (2 * OBLIQUE_KX * CAM_Z) / Math.max(1, width);
  e[13] += (2 * OBLIQUE_KY * CAM_Z) / Math.max(1, height);

  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function setObliqueRay(
  raycaster: THREE.Raycaster,
  ndcX: number,
  ndcY: number,
  camera: THREE.Camera
) {
  const origin = new THREE.Vector3(ndcX, ndcY, -1).unproject(camera);
  const target = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
  const dir = target.sub(origin).normalize();
  raycaster.set(origin, dir);
}

const STATUS_META: Record<
  Bus['status'],
  { color: string; label: string }
> = {
  moving: { color: '#22c55e', label: 'Moving' },
  idle: { color: '#3b82f6', label: 'Idle' },
  overspeeding: { color: '#f59e0b', label: 'Overspeed' },
  parked: { color: '#94a3b8', label: 'Parked' },
  offline: { color: '#ef4444', label: 'Offline' },
};

export const ThreeBusLayer: React.FC<ThreeBusLayerProps> = ({
  buses,
  routesMap,
  selectedBusId,
  followBusId,
  playbackActive,
  playbackBusData,
  onToggleSelectBus,
  onDeselectAll,
}) => {
  const map = useMap();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const calloutRef = useRef<HTMLDivElement | null>(null);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const busRootGroupRef = useRef<THREE.Group | null>(null);

  const assetRef = useRef<LoadedCoachAsset | null>(null);
  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);
  const envRtRef = useRef<THREE.WebGLRenderTarget | null>(null);

  // Pool of active 3D GLB coach wrappers keyed by bus ID
  const busMeshesRef = useRef<
    Map<
      string,
      {
        wrapper: THREE.Group;
        headingGroup: THREE.Group;
        pulseRing: THREE.Mesh;
        outerRing: THREE.Mesh;
        shadowMesh: THREE.Mesh;
        screenX: number;
        screenY: number;
      }
    >
  >(new Map());

  // Latest props ref for zero-lag 60fps animation loop without recreating WebGL scene
  const propsRef = useRef({
    buses,
    routesMap,
    selectedBusId,
    followBusId,
    playbackActive,
    playbackBusData,
  });
  propsRef.current = {
    buses,
    routesMap,
    selectedBusId,
    followBusId,
    playbackActive,
    playbackBusData,
  };

  const [assetReady, setAssetReady] = useState(false);

  // Smooth playback interpolator ref
  const playbackSmoothRef = useRef<{
    progress: number;
    lat: number;
    lng: number;
    heading: number;
  }>({ progress: 0, lat: 7.2, lng: 80.1, heading: 45 });

  // Throttled telemetry snapshot ref for Zustand UI panels
  const lastSyncMsRef = useRef<number>(0);
  const syncEngineTelemetry = useBusStore((s) => s.syncEngineTelemetry);

  // Initialize Three.js WebGLRenderer, RoomEnvironment PBR lighting, and load exact uploaded .glb once
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const width = map.getSize().x || host.clientWidth || 1200;
    const height = map.getSize().y || host.clientHeight || 800;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.pointerEvents = 'none';

    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // 360° symmetric Z-up studio PMREM environment for balanced highlights without washout
    const envRt = buildZUpStudioEnvironment(renderer);
    scene.environment = envRt.texture;
    scene.environmentIntensity = 0.34;
    envRtRef.current = envRt;

    // Calibrated Z-up 360° outdoor light rig (+Z = sky, -Z = neutral asphalt bounce)
    const ambientLight = new THREE.AmbientLight('#fff5f5', 0.42);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight('#ffffff', '#9aa5b5', 1.12);
    hemiLight.position.set(0, 0, 1);
    scene.add(hemiLight);

    const keySun = new THREE.DirectionalLight('#fffbf5', 1.24);
    keySun.position.set(-480, -680, 560);
    scene.add(keySun);

    const seFill = new THREE.DirectionalLight('#f8fafc', 1.15);
    seFill.position.set(660, -480, 380);
    scene.add(seFill);

    const westFill = new THREE.DirectionalLight('#f8fafc', 0.95);
    westFill.position.set(-680, 240, 340);
    scene.add(westFill);

    const northRim = new THREE.DirectionalLight('#f1f5f9', 0.85);
    northRim.position.set(240, 740, 340);
    scene.add(northRim);

    const busRootGroup = new THREE.Group();
    scene.add(busRootGroup);
    busRootGroupRef.current = busRootGroup;

    const camera = new THREE.OrthographicCamera(
      -width / 2,
      width / 2,
      height / 2,
      -height / 2,
      -450,
      450
    );
    updateObliqueOrthoCamera(camera, width, height);
    cameraRef.current = camera;

    shadowTexRef.current = createShadowTexture();

    let cancelled = false;
    loadUploadedCoachGLB()
      .then((asset) => {
        if (cancelled) return;
        assetRef.current = asset;
        setAssetReady(true);
      })
      .catch((err) => {
        console.error('Failed to load /models/leyland-red-coach.glb:', err);
      });

    return () => {
      cancelled = true;
      for (const entry of busMeshesRef.current.values()) {
        entry.pulseRing.geometry.dispose();
        (entry.pulseRing.material as THREE.Material).dispose();
        entry.outerRing.geometry.dispose();
        (entry.outerRing.material as THREE.Material).dispose();
        entry.shadowMesh.geometry.dispose();
        (entry.shadowMesh.material as THREE.Material).dispose();
      }
      busMeshesRef.current.clear();
      shadowTexRef.current?.dispose();
      envRtRef.current?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      busRootGroupRef.current = null;
    };
  }, [map]);

  // Synchronize engine whenever bus list or routes update
  useEffect(() => {
    const routesList = Object.values(routesMap);
    roadVehicleEngine.initFromBuses(buses, routesList);
  }, [buses, routesMap]);

  // Helper to allocate a pooled 3D coach wrapper cloning the loaded .glb
  const getOrCreateBusNode = (busId: string) => {
    const existing = busMeshesRef.current.get(busId);
    if (existing) return existing;
    const asset = assetRef.current;
    const rootGroup = busRootGroupRef.current;
    if (!asset || !rootGroup) return null;

    const wrapper = new THREE.Group();
    wrapper.userData.busId = busId;

    // Ground contact shadow directly on the asphalt surface (Z = 0.02)
    const shadowGeo = new THREE.PlaneGeometry(
      asset.widthMeters * 1.16,
      asset.lengthMeters * 1.03
    );
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexRef.current,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.z = 0.02;

    // Selection target rings sized cleanly outside the 12m coach footprint (radius > 6.5m)
    const innerRingGeo = new THREE.RingGeometry(6.8, 7.6, 40);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pulseRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    pulseRing.position.z = 0.01;
    pulseRing.visible = false;

    const outerRingGeo = new THREE.RingGeometry(8.6, 9.4, 40);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: '#f87171',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.z = 0.01;
    outerRing.visible = false;

    const headingGroup = new THREE.Group();
    const glbClone = asset.prototype.clone(true);
    // Tag every child mesh so Three.Raycaster returns the exact busId immediately
    glbClone.traverse((child) => {
      child.userData.busId = busId;
    });

    headingGroup.add(shadowMesh);
    headingGroup.add(glbClone);

    wrapper.add(pulseRing);
    wrapper.add(outerRing);
    wrapper.add(headingGroup);
    rootGroup.add(wrapper);

    const record = {
      wrapper,
      headingGroup,
      pulseRing,
      outerRing,
      shadowMesh,
      screenX: -9999,
      screenY: -9999,
    };
    busMeshesRef.current.set(busId, record);
    return record;
  };

  // Frame-independent 60fps animation & WebGL projection loop synchronized cleanly with Leaflet camera
  useEffect(() => {
    if (!assetReady) return;

    let rafId = 0;
    let prevTime = performance.now();

    const tick = (now: number) => {
      const dt = (now - prevTime) / 1000;
      prevTime = now;

      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const asset = assetRef.current;

      if (!renderer || !scene || !camera || !asset) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const size = map.getSize();
      const width = size.x;
      const height = size.y;
      if (width <= 0 || height <= 0) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Match WebGL viewport size cleanly if container resized
      const curSize = renderer.getSize(new THREE.Vector2());
      if (curSize.x !== width || curSize.y !== height) {
        renderer.setSize(width, height, false);
      }
      updateObliqueOrthoCamera(camera, width, height);

      const zoom = map.getZoom();
      const worldScale = computeScaleForZoom(zoom, asset.lengthMeters);

      const {
        buses: activeBuses,
        selectedBusId: selId,
        followBusId: flwId,
        playbackActive: isPlayback,
        playbackBusData: pbData,
      } = propsRef.current;

      // 1. Advance physics along real Sri Lankan OSRM road polylines
      roadVehicleEngine.step(dt, zoom);

      // 2. If following a bus in street-level 3D mode, smoothly pan Leaflet right onto the 60fps vehicle
      if (!isPlayback && flwId) {
        const flwKin = roadVehicleEngine.getKinematics(flwId);
        if (flwKin) {
          const curCenter = map.getCenter();
          const distDeg = Math.hypot(
            curCenter.lat - flwKin.lat,
            curCenter.lng - flwKin.lng
          );
          // Only lock seamlessly once the initial flyTo settles nearby
          if (distDeg < 0.08 && zoom >= 12) {
            map.setView([flwKin.lat, flwKin.lng], zoom, { animate: false });
          }
        }
      }

      const activeRenderIds = new Set<string>();
      let calloutBusInfo: {
        plate: string;
        speedKmh: number;
        status: Bus['status'];
        screenX: number;
        screenY: number;
      } | null = null;

      if (isPlayback && pbData) {
        activeRenderIds.add(pbData.id);
        const node = getOrCreateBusNode(pbData.id);
        if (node) {
          // Smoothly glide playback coach along historical road route
          const sm = playbackSmoothRef.current;
          if (Math.abs(pbData.progress - sm.progress) > 0.25) {
            sm.progress = pbData.progress;
          } else {
            sm.progress = lerp(
              sm.progress,
              pbData.progress,
              1 - Math.exp(-9 * dt)
            );
          }

          let drawLat = pbData.lat;
          let drawLng = pbData.lng;
          let drawHeading = pbData.heading;
          if (pbData.route && pbData.route.path.length > 2) {
            const roadPt = interpolateAlongPolyline(
              pbData.route.path,
              sm.progress,
              1
            );
            drawLat = roadPt.lat;
            drawLng = roadPt.lng;
            drawHeading = roadPt.heading;
          }

          const pt = map.latLngToContainerPoint([drawLat, drawLng]);
          const gx = pt.x - width / 2;
          const gy = -(pt.y - height / 2);

          node.wrapper.visible = true;
          node.wrapper.position.set(gx, gy, 0);
          node.wrapper.scale.setScalar(worldScale * 1.14);
          node.headingGroup.rotation.z = -THREE.MathUtils.degToRad(drawHeading);
          node.screenX = pt.x;
          node.screenY = pt.y;

          const pulseT = (now * 0.0025) % 1;
          node.pulseRing.visible = true;
          node.outerRing.visible = true;
          node.outerRing.scale.setScalar(0.95 + pulseT * 0.45);
          (node.outerRing.material as THREE.MeshBasicMaterial).opacity =
            0.72 * (1 - pulseT);

          const anchor = computeCalloutAnchor(
            pt,
            drawHeading,
            worldScale * 1.14,
            asset
          );
          calloutBusInfo = {
            plate: pbData.numberPlate,
            speedKmh: pbData.speedKmh,
            status: 'moving',
            screenX: anchor.screenX,
            screenY: anchor.screenY,
          };
        }
      } else {
        for (const bus of activeBuses) {
          const kin = roadVehicleEngine.getKinematics(bus.id);
          const lat = kin ? kin.lat : bus.lat;
          const lng = kin ? kin.lng : bus.lng;
          const headingDeg = kin ? kin.headingDeg : bus.heading;
          const speedKmh = kin ? Math.round(kin.speedKmh) : bus.speedKmh;
          const status = kin ? kin.status : bus.status;

          const pt = map.latLngToContainerPoint([lat, lng]);
          const isSel = bus.id === selId;

          // Viewport frustum cull off-screen coaches for crisp 60fps performance
          if (
            !isSel &&
            (pt.x < -120 || pt.x > width + 120 || pt.y < -120 || pt.y > height + 120)
          ) {
            continue;
          }

          activeRenderIds.add(bus.id);
          const node = getOrCreateBusNode(bus.id);
          if (!node) continue;

          const gx = pt.x - width / 2;
          const gy = -(pt.y - height / 2);
          const selBoost = zoom < 10 ? 1.24 : 1.15;
          const finalScale = isSel ? worldScale * selBoost : worldScale;

          node.wrapper.visible = true;
          node.wrapper.position.set(gx, gy, isSel ? 2 : 0);
          node.wrapper.scale.setScalar(finalScale);
          node.headingGroup.rotation.z = -THREE.MathUtils.degToRad(headingDeg);
          node.screenX = pt.x;
          node.screenY = pt.y;

          if (isSel) {
            const pulseT = (now * 0.0022) % 1;
            node.pulseRing.visible = true;
            node.outerRing.visible = true;
            node.outerRing.scale.setScalar(0.95 + pulseT * 0.45);
            (node.outerRing.material as THREE.MeshBasicMaterial).opacity =
              0.7 * (1 - pulseT);

            const anchor = computeCalloutAnchor(
              pt,
              headingDeg,
              finalScale,
              asset
            );
            calloutBusInfo = {
              plate: bus.numberPlate,
              speedKmh,
              status,
              screenX: anchor.screenX,
              screenY: anchor.screenY,
            };
          } else {
            node.pulseRing.visible = false;
            node.outerRing.visible = false;
          }
        }
      }

      // Hide any pooled buses not in the current viewport/filter set
      for (const [id, entry] of busMeshesRef.current.entries()) {
        if (!activeRenderIds.has(id)) {
          entry.wrapper.visible = false;
        }
      }

      // Position floating HTML callout directly without triggering React re-renders
      const calloutEl = calloutRef.current;
      if (calloutEl) {
        if (calloutBusInfo) {
          const meta = STATUS_META[calloutBusInfo.status] || STATUS_META.moving;
          calloutEl.style.opacity = '1';
          calloutEl.style.transform = `translate3d(${Math.round(
            calloutBusInfo.screenX
          )}px, ${Math.round(calloutBusInfo.screenY - 16)}px, 0) translate(-50%, -100%)`;

          const plateSpan = calloutEl.querySelector('[data-plate]');
          const speedSpan = calloutEl.querySelector('[data-speed]');
          const statusDot = calloutEl.querySelector('[data-dot]') as HTMLElement | null;
          const statusLabel = calloutEl.querySelector('[data-status]') as HTMLElement | null;

          if (plateSpan) plateSpan.textContent = calloutBusInfo.plate;
          if (speedSpan) speedSpan.textContent = `${calloutBusInfo.speedKmh} km/h`;
          if (statusDot) {
            statusDot.style.background = meta.color;
            statusDot.style.boxShadow = `0 0 8px ${meta.color}`;
          }
          if (statusLabel) {
            statusLabel.textContent = meta.label;
            statusLabel.style.color = meta.color;
          }
        } else {
          calloutEl.style.opacity = '0';
        }
      }

      renderer.render(scene, camera);

      // Sync lightweight route/distance/speed telemetry to UI cards at ~2Hz (500ms)
      if (now - lastSyncMsRef.current > 500) {
        lastSyncMsRef.current = now;
        syncEngineTelemetry(roadVehicleEngine.getStoreSyncSnapshot());
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [assetReady, map, syncEngineTelemetry]);

  // Raycast hit-test against exact 3D .glb meshes + generous bounding fallback at zoomed-out overview
  const hitTestBusAtPoint = useMemo(
    () => (containerPt: { x: number; y: number }): string | null => {
      const camera = cameraRef.current;
      const rootGroup = busRootGroupRef.current;
      if (!camera || !rootGroup) return null;

      const size = map.getSize();
      const ndcX = (containerPt.x / size.x) * 2 - 1;
      const ndcY = -(containerPt.y / size.y) * 2 + 1;

      const raycaster = new THREE.Raycaster();
      setObliqueRay(raycaster, ndcX, ndcY, camera);

      const visibleRoots: THREE.Object3D[] = [];
      for (const entry of busMeshesRef.current.values()) {
        if (entry.wrapper.visible) visibleRoots.push(entry.wrapper);
      }

      const hits = raycaster.intersectObjects(visibleRoots, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (typeof obj.userData?.busId === 'string') {
            return obj.userData.busId;
          }
          obj = obj.parent;
        }
      }

      // Zoom-aware fallback radius so small zoomed-out buses remain easy to pick individually
      const currentZoom = map.getZoom();
      const maxFallbackDist = currentZoom < 9.5 ? 20 : currentZoom < 13 ? 26 : 32;
      const verticalOffset = currentZoom < 9.5 ? 4 : currentZoom < 13 ? 8 : 11;
      let closestId: string | null = null;
      let closestDist = maxFallbackDist;
      for (const [id, entry] of busMeshesRef.current.entries()) {
        if (!entry.wrapper.visible) continue;
        const d = Math.hypot(
          containerPt.x - entry.screenX,
          containerPt.y - (entry.screenY - verticalOffset)
        );
        if (d < closestDist) {
          closestDist = d;
          closestId = id;
        }
      }
      return closestId;
    },
    [map]
  );

  // Wire Leaflet pointer click & cursor hover directly to our 3D Raycaster without blocking map pan/zoom
  useMapEvents({
    mousemove: (e) => {
      const hitId = hitTestBusAtPoint(e.containerPoint);
      map.getContainer().style.cursor = hitId ? 'pointer' : '';
    },
    click: (e) => {
      const hitId = hitTestBusAtPoint(e.containerPoint);
      if (hitId) {
        if (!propsRef.current.playbackActive) {
          onToggleSelectBus(hitId);
        }
      } else {
        onDeselectAll();
      }
    },
  });

  return (
    <>
      {/* Full-viewport WebGL canvas synced 1:1 with Leaflet (renders 3D .glb coaches cleanly above polylines while remaining inside z-0 map stacking context) */}
      <div
        ref={containerRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[620] overflow-hidden"
      />

      {/* Single Floating Glass Callout Bubble Tracked Right Above Selected/Playback 3D GLB Coach */}
      <div
        ref={calloutRef}
        style={{ opacity: 0, transition: 'opacity 150ms ease' }}
        className="pointer-events-none absolute top-0 left-0 z-[640] select-none"
      >
        <div
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)' }}
          className="relative backdrop-blur-xl border border-white/25 rounded-2xl px-4 py-2 text-white shadow-[0_14px_32px_rgba(15,23,42,0.55)] whitespace-nowrap font-display"
        >
          <div
            data-plate=""
            className="text-sm font-extrabold tracking-tight text-center leading-tight text-white"
          >
            WP ND-3302
          </div>
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold mt-0.5">
            <span
              data-dot=""
              className="w-2 h-2 rounded-full inline-block bg-emerald-500"
            />
            <span data-status="" className="text-emerald-400">
              Moving
            </span>
            <span className="opacity-50 text-white">·</span>
            <span data-speed="" className="text-slate-100">
              52 km/h
            </span>
          </div>
          <div
            style={{ borderTopColor: 'rgba(15, 23, 42, 0.94)' }}
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[7px] border-l-transparent border-r-[7px] border-r-transparent border-t-[8px]"
          />
        </div>
      </div>
    </>
  );
};
