import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { computeLipSyncAmplitude } from '../lib/education';
import type { AvatarExpression, AvatarPersona } from '../lib/education';

interface ThreeAvatarTeacherProps {
  persona: AvatarPersona;
  isSpeaking: boolean;
  expression: AvatarExpression;
  audioLevelRef: React.MutableRefObject<number>;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.35)');
  grad.addColorStop(0.55, 'rgba(37, 99, 235, 0.14)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function ThreeAvatarTeacher({
  persona,
  isSpeaking,
  expression,
  audioLevelRef,
}: ThreeAvatarTeacherProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ persona, isSpeaking, expression });

  useEffect(() => {
    stateRef.current = { persona, isSpeaking, expression };
  }, [persona, isSpeaking, expression]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4f7ff);
    scene.fog = new THREE.Fog(0xf4f7ff, 5.5, 13);

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 30);
    camera.position.set(0, 1.18, 2.28);
    camera.lookAt(0, 1.04, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'avatar-3d-canvas');
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xe0edff, 0xdbeafe, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e8, 1.65);
    keyLight.position.set(2.4, 3.2, 2.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 10;
      const d = 1.8;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7c3aed, 0.9);
    rimLight.position.set(-2.2, 2.4, -2.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x2563eb, 0.45);
    fillLight.position.set(-2.2, 1.1, 2.0);
    scene.add(fillLight);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };

    // Ground & Studio Pedestal
    const shadowTex = createRadialShadowTexture();
    textures.push(shadowTex);

    const floorPlane = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(3.5, 48)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xeef2ff, roughness: 0.9, metalness: 0.05 })),
    );
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.y = 0;
    floorPlane.receiveShadow = !isSoftwareGl;
    scene.add(floorPlane);

    const contactShadow = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.85, 1.85)),
      trackMat(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.7,
        }),
      ),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.015;
    scene.add(contactShadow);

    // Subtle Studio Holographic Backdrop Rings
    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 1.25, -0.75);
    const outerRingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x2563eb,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.75,
      }),
    );
    const outerRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.98, 0.014, 14, 64)), outerRingMat);
    haloGroup.add(outerRing);

    const innerRingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8b5cf6,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.3,
        roughness: 0.3,
        metalness: 0.7,
      }),
    );
    const innerRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.76, 0.009, 12, 64)), innerRingMat);
    haloGroup.add(innerRing);
    scene.add(haloGroup);

    // Shared PBR Materials
    const skinMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6b28a,
        roughness: 0.52,
        metalness: 0.0,
        sheen: 0.25,
        sheenRoughness: 0.65,
      }),
    );
    const blazerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a8a,
        roughness: 0.78,
        metalness: 0.08,
      }),
    );
    const shirtMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.65,
        metalness: 0.02,
      }),
    );
    const accentFabricMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7c3aed,
        roughness: 0.42,
        metalness: 0.18,
      }),
    );
    const metalAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.18,
        metalness: 0.92,
      }),
    );
    const hairMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e1b24,
        roughness: 0.62,
        metalness: 0.05,
      }),
    );
    const scleraMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.2,
        metalness: 0.0,
      }),
    );
    const irisMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2b1d14,
        roughness: 0.15,
        metalness: 0.05,
      }),
    );
    const lipMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb9685d,
        roughness: 0.44,
        metalness: 0.02,
      }),
    );
    const mouthCavityMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x451218,
        roughness: 0.85,
      }),
    );

    // Root Avatar Group (Bottom-center grounded at y=0)
    const avatarRoot = new THREE.Group();
    scene.add(avatarRoot);

    // Podium Base
    const podiumMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.15 }),
    );
    const podiumBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.46, 0.54, 0.14, 36)),
      podiumMat,
    );
    podiumBase.position.y = 0.07;
    podiumBase.receiveShadow = !isSoftwareGl;
    avatarRoot.add(podiumBase);

    const podiumTrim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.47, 0.015, 12, 48)),
      outerRingMat,
    );
    podiumTrim.rotation.x = Math.PI / 2;
    podiumTrim.position.y = 0.14;
    avatarRoot.add(podiumTrim);

    // Body Group
    const upperBody = new THREE.Group();
    upperBody.position.y = 0.14;
    avatarRoot.add(upperBody);

    // Torso (Blazer + Shirt V-Neck)
    const torsoMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.29, 0.68, 28)),
      blazerMat,
    );
    torsoMesh.position.y = 0.36;
    torsoMesh.scale.set(1.18, 1, 0.72);
    torsoMesh.castShadow = !isSoftwareGl;
    upperBody.add(torsoMesh);

    // Shoulders Smooth Bridge
    const shoulderGeo = trackGeo(new THREE.CapsuleGeometry(0.095, 0.34, 8, 16));
    const shoulders = new THREE.Mesh(shoulderGeo, blazerMat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.y = 0.66;
    shoulders.scale.set(1, 1, 0.78);
    shoulders.castShadow = !isSoftwareGl;
    upperBody.add(shoulders);

    // Crisp Shirt Front
    const shirtFront = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.12, 0.36, 16)),
      shirtMat,
    );
    shirtFront.rotation.x = Math.PI;
    shirtFront.position.set(0, 0.56, 0.155);
    shirtFront.scale.set(1, 1, 0.35);
    upperBody.add(shirtFront);

    // Lapels
    const lapelGeo = trackGeo(new THREE.BoxGeometry(0.065, 0.32, 0.025));
    const leftLapel = new THREE.Mesh(lapelGeo, blazerMat);
    leftLapel.position.set(-0.08, 0.55, 0.185);
    leftLapel.rotation.z = -0.24;
    upperBody.add(leftLapel);

    const rightLapel = new THREE.Mesh(lapelGeo, blazerMat);
    rightLapel.position.set(0.08, 0.55, 0.185);
    rightLapel.rotation.z = 0.24;
    upperBody.add(rightLapel);

    // Tie (Male) / Pendant (Female)
    const maleTie = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.032, 0.28, 8)),
      accentFabricMat,
    );
    maleTie.rotation.x = Math.PI;
    maleTie.position.set(0, 0.52, 0.19);
    maleTie.scale.set(1, 1, 0.35);
    upperBody.add(maleTie);

    const femaleNecklace = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.09, 0.008, 10, 28, Math.PI)),
      metalAccentMat,
    );
    femaleNecklace.rotation.z = Math.PI;
    femaleNecklace.position.set(0, 0.73, 0.12);
    upperBody.add(femaleNecklace);

    // Lapel Pin
    const lapelPin = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.018, 1)),
      metalAccentMat,
    );
    lapelPin.position.set(-0.12, 0.58, 0.205);
    upperBody.add(lapelPin);

    // Articulated Arms
    const leftArmGroup = new THREE.Group();
    leftArmGroup.position.set(-0.29, 0.66, 0);
    upperBody.add(leftArmGroup);

    const armSleeveGeo = trackGeo(new THREE.CapsuleGeometry(0.062, 0.34, 8, 14));
    const leftSleeve = new THREE.Mesh(armSleeveGeo, blazerMat);
    leftSleeve.position.set(-0.03, -0.2, 0.02);
    leftSleeve.rotation.z = -0.14;
    leftSleeve.castShadow = !isSoftwareGl;
    leftArmGroup.add(leftSleeve);

    const handGeo = trackGeo(new THREE.SphereGeometry(0.046, 16, 14));
    const leftHand = new THREE.Mesh(handGeo, skinMat);
    leftHand.position.set(-0.06, -0.43, 0.08);
    leftArmGroup.add(leftHand);

    const rightArmGroup = new THREE.Group();
    rightArmGroup.position.set(0.29, 0.66, 0);
    upperBody.add(rightArmGroup);

    const rightSleeve = new THREE.Mesh(armSleeveGeo, blazerMat);
    rightSleeve.position.set(0.03, -0.2, 0.02);
    rightSleeve.rotation.z = 0.14;
    rightSleeve.castShadow = !isSoftwareGl;
    rightArmGroup.add(rightSleeve);

    const rightHand = new THREE.Mesh(handGeo, skinMat);
    rightHand.position.set(0.06, -0.43, 0.08);
    rightArmGroup.add(rightHand);

    // Neck + Head Group
    const neckMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.068, 0.082, 0.16, 20)),
      skinMat,
    );
    neckMesh.position.y = 0.77;
    upperBody.add(neckMesh);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.99, 0.01);
    upperBody.add(headGroup);

    // Cranium + Jaw Blend
    const cranium = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.195, 32, 28)),
      skinMat,
    );
    cranium.scale.set(0.92, 1.12, 0.96);
    cranium.castShadow = !isSoftwareGl;
    headGroup.add(cranium);

    // Ears
    const earGeo = trackGeo(new THREE.SphereGeometry(0.036, 14, 12));
    const leftEar = new THREE.Mesh(earGeo, skinMat);
    leftEar.position.set(-0.18, -0.01, -0.01);
    leftEar.scale.set(0.55, 1.15, 0.8);
    headGroup.add(leftEar);

    const rightEar = new THREE.Mesh(earGeo, skinMat);
    rightEar.position.set(0.18, -0.01, -0.01);
    rightEar.scale.set(0.55, 1.15, 0.8);
    headGroup.add(rightEar);

    // Nose
    const nose = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.026, 0.072, 12)),
      skinMat,
    );
    nose.position.set(0, -0.015, 0.195);
    nose.rotation.x = Math.PI * 0.18;
    nose.scale.set(0.8, 1, 0.75);
    headGroup.add(nose);

    // Eyes & Eyelids
    const createEye = (xOffset: number) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(xOffset, 0.03, 0.162);

      const sclera = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.028, 18, 16)), scleraMat);
      sclera.scale.set(1.1, 0.85, 0.65);
      eyeGroup.add(sclera);

      const iris = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.015, 16, 14)), irisMat);
      iris.position.z = 0.014;
      iris.scale.set(1, 1, 0.6);
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.008, 12, 12)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0x050505 })),
      );
      pupil.position.z = 0.021;
      eyeGroup.add(pupil);

      const catchlight = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.0038, 8, 8)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff })),
      );
      catchlight.position.set(0.005, 0.005, 0.026);
      eyeGroup.add(catchlight);

      const eyelid = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.03, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        skinMat,
      );
      eyelid.scale.set(1.12, 0.88, 0.72);
      eyelid.rotation.x = -Math.PI * 0.48;
      eyeGroup.add(eyelid);

      return { eyeGroup, eyelid };
    };

    const leftEye = createEye(-0.064);
    const rightEye = createEye(0.064);
    headGroup.add(leftEye.eyeGroup);
    headGroup.add(rightEye.eyeGroup);

    // Eyebrows
    const browGeo = trackGeo(new THREE.CapsuleGeometry(0.008, 0.044, 6, 10));
    const leftBrow = new THREE.Mesh(browGeo, hairMat);
    leftBrow.rotation.z = Math.PI / 2;
    leftBrow.position.set(-0.064, 0.072, 0.172);
    headGroup.add(leftBrow);

    const rightBrow = new THREE.Mesh(browGeo, hairMat);
    rightBrow.rotation.z = Math.PI / 2;
    rightBrow.position.set(0.064, 0.072, 0.172);
    headGroup.add(rightBrow);

    // Articulated Mouth & Lip Sync Assembly
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.088, 0.168);
    headGroup.add(mouthGroup);

    const mouthCavity = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.032, 16, 12)),
      mouthCavityMat,
    );
    mouthCavity.scale.set(1.25, 0.25, 0.5);
    mouthGroup.add(mouthCavity);

    const upperLip = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0085, 0.048, 6, 12)),
      lipMat,
    );
    upperLip.rotation.z = Math.PI / 2;
    upperLip.position.set(0, 0.009, 0.012);
    mouthGroup.add(upperLip);

    const lowerLip = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0095, 0.044, 6, 12)),
      lipMat,
    );
    lowerLip.rotation.z = Math.PI / 2;
    lowerLip.position.set(0, -0.009, 0.012);
    mouthGroup.add(lowerLip);

    // Male Hair + Glasses
    const maleHairGroup = new THREE.Group();
    const maleCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.202, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.43)),
      hairMat,
    );
    maleCap.scale.set(0.95, 1.06, 0.98);
    maleCap.position.set(0, 0.032, -0.022);
    maleCap.rotation.x = -0.38;
    maleHairGroup.add(maleCap);

    const maleQuiff = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.034, 0.13, 8, 12)),
      hairMat,
    );
    maleQuiff.position.set(0.01, 0.195, 0.015);
    maleQuiff.rotation.set(-0.12, 0.1, Math.PI / 2 - 0.12);
    maleHairGroup.add(maleQuiff);

    // Glasses for Prof. Amit
    const frameMat = metalAccentMat;
    const leftLensRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.039, 0.0038, 8, 24)), frameMat);
    leftLensRim.position.set(-0.064, 0.03, 0.192);
    maleHairGroup.add(leftLensRim);
    const rightLensRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.039, 0.0038, 8, 24)), frameMat);
    rightLensRim.position.set(0.064, 0.03, 0.192);
    maleHairGroup.add(rightLensRim);
    const bridgeRim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.005, 0.005)), frameMat);
    bridgeRim.position.set(0, 0.032, 0.192);
    maleHairGroup.add(bridgeRim);

    headGroup.add(maleHairGroup);

    // Female Hair + Bun + Earrings
    const femaleHairGroup = new THREE.Group();
    const femaleCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.204, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.44)),
      hairMat,
    );
    femaleCap.scale.set(0.97, 1.06, 1.0);
    femaleCap.position.set(0, 0.032, -0.024);
    femaleCap.rotation.x = -0.42;
    femaleHairGroup.add(femaleCap);

    const hairBun = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 20, 16)), hairMat);
    hairBun.position.set(0, 0.09, -0.21);
    femaleHairGroup.add(hairBun);

    const sideWaveGeo = trackGeo(new THREE.CapsuleGeometry(0.038, 0.2, 8, 12));
    const leftWave = new THREE.Mesh(sideWaveGeo, hairMat);
    leftWave.position.set(-0.17, -0.02, -0.035);
    leftWave.rotation.z = 0.12;
    femaleHairGroup.add(leftWave);

    const rightWave = new THREE.Mesh(sideWaveGeo, hairMat);
    rightWave.position.set(0.17, -0.02, -0.035);
    rightWave.rotation.z = -0.12;
    femaleHairGroup.add(rightWave);

    const earringGeo = trackGeo(new THREE.SphereGeometry(0.012, 12, 10));
    const leftEarring = new THREE.Mesh(earringGeo, metalAccentMat);
    leftEarring.position.set(-0.185, -0.052, -0.01);
    femaleHairGroup.add(leftEarring);
    const rightEarring = new THREE.Mesh(earringGeo, metalAccentMat);
    rightEarring.position.set(0.185, -0.052, -0.01);
    femaleHairGroup.add(rightEarring);

    headGroup.add(femaleHairGroup);

    // Apply Persona Styling
    const applyPersonaAppearance = (p: AvatarPersona) => {
      if (p === 'male') {
        maleHairGroup.visible = true;
        femaleHairGroup.visible = false;
        maleTie.visible = true;
        femaleNecklace.visible = false;
        blazerMat.color.setHex(0x1e3a8a);
        accentFabricMat.color.setHex(0x2563eb);
        lipMat.color.setHex(0xb46c60);
        shoulders.scale.set(1.06, 1, 0.8);
      } else {
        maleHairGroup.visible = false;
        femaleHairGroup.visible = true;
        maleTie.visible = false;
        femaleNecklace.visible = true;
        blazerMat.color.setHex(0x4c1d95);
        accentFabricMat.color.setHex(0x7c3aed);
        lipMat.color.setHex(0xc4586a);
        shoulders.scale.set(0.95, 1, 0.74);
      }
    };

    applyPersonaAppearance(stateRef.current.persona);
    let lastPersona = stateRef.current.persona;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let prevTime = performance.now();
    let elapsed = 0;
    let nextBlinkAt = 2.6;
    let smoothMouthOpen = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - prevTime) / 1000);
      prevTime = now;
      elapsed += dt;

      const { persona: activePersona, isSpeaking: speaking, expression: expr } = stateRef.current;

      if (activePersona !== lastPersona) {
        applyPersonaAppearance(activePersona);
        lastPersona = activePersona;
      }

      // Background Halo Gentle Rotation
      outerRing.rotation.z = elapsed * 0.16;
      innerRing.rotation.z = -elapsed * 0.24;

      // Breathing & Idle Sway
      upperBody.position.y = 0.14 + Math.sin(elapsed * 2.1) * 0.008;

      // Head Expression & Teaching Gestures
      let targetHeadPitch = Math.sin(elapsed * 1.1) * 0.025;
      let targetHeadYaw = Math.sin(elapsed * 0.7) * 0.045;
      let targetHeadRoll = 0;
      let browLift = 0;
      let browTilt = 0;

      if (expr === 'explaining') {
        targetHeadPitch += Math.sin(elapsed * 4.2) * 0.035;
        targetHeadYaw += Math.sin(elapsed * 2.1) * 0.065;
        browLift = 0.008;
      } else if (expr === 'encouraging') {
        targetHeadRoll = 0.04;
        browLift = 0.011;
      } else if (expr === 'thinking') {
        targetHeadPitch = -0.06;
        targetHeadYaw = 0.11;
        targetHeadRoll = -0.05;
        browTilt = 0.12;
      }

      headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, targetHeadPitch, 6, dt);
      headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, targetHeadYaw, 6, dt);
      headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, targetHeadRoll, 6, dt);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, 0.072 + browLift, 8, dt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, 0.072 + browLift, 8, dt);
      leftBrow.rotation.z = Math.PI / 2 + browTilt;
      rightBrow.rotation.z = Math.PI / 2 - browTilt;

      // Arm Teaching Motion
      const gestureAmp = speaking ? 0.16 : 0.025;
      leftArmGroup.rotation.x = THREE.MathUtils.damp(
        leftArmGroup.rotation.x,
        -0.12 - Math.abs(Math.sin(elapsed * 3.1)) * gestureAmp,
        7,
        dt,
      );
      rightArmGroup.rotation.x = THREE.MathUtils.damp(
        rightArmGroup.rotation.x,
        -0.12 - Math.abs(Math.cos(elapsed * 2.7)) * gestureAmp,
        7,
        dt,
      );

      // Blinking
      let blinkAmount = 0;
      if (elapsed >= nextBlinkAt) {
        const blinkProgress = (elapsed - nextBlinkAt) / 0.16;
        if (blinkProgress < 1) {
          blinkAmount = Math.sin(blinkProgress * Math.PI);
        } else {
          nextBlinkAt = elapsed + 2.8 + Math.random() * 2.0;
        }
      }
      const lidRotation = -Math.PI * 0.48 + blinkAmount * Math.PI * 0.45;
      leftEye.eyelid.rotation.x = lidRotation;
      rightEye.eyelid.rotation.x = lidRotation;

      // Lip Synchronization
      const targetMouth = computeLipSyncAmplitude(elapsed, speaking, audioLevelRef.current);
      smoothMouthOpen = THREE.MathUtils.damp(smoothMouthOpen, targetMouth, 18, dt);

      upperLip.position.y = 0.008 + smoothMouthOpen * 0.006;
      lowerLip.position.y = -0.008 - smoothMouthOpen * 0.022;
      mouthCavity.scale.y = 0.22 + smoothMouthOpen * 0.85;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 280);
      const h = Math.max(container.clientHeight, 280);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      envTexture.dispose();
      textures.forEach((t) => t.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [audioLevelRef]);

  return (
    <div
      ref={mountRef}
      data-testid="avatar-3d-stage"
      data-persona={persona}
      data-speaking={isSpeaking ? 'true' : 'false'}
      data-expression={expression}
      className="w-full h-full min-h-[320px] rounded-2xl overflow-hidden bg-[#f4f7ff]"
    />
  );
}
