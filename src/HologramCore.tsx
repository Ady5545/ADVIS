import { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { SystemState } from './App';
import { useGestureEngine } from './GestureContext';

interface HologramProps {
  systemState: SystemState;
  audioLevel: number;
  bass?: number;
  treble?: number;
  hologramIntensity?: number;
  themeColor?: string;
  handTracking?: any;
  isSpatial?: boolean;
  reducedMotion?: boolean;
}

const TAU = Math.PI * 2;
const CORE_RADIUS = 3.4;
const WAVE_POINTS = 128;
const WAVE_RADII = [1.56, 2.18, 2.56];
const STATE_COLORS: Partial<Record<SystemState, string>> = {
  BOOTING: '#0876d1', CONNECTING: '#267fc7', LISTENING: '#27dfff',
  THINKING: '#168bff', SEARCHING: '#3d70ff', ANALYZING: '#63b5ff',
  SPEAKING: '#b8f5ff', ONLINE_ACTIVE: '#35baff', OFFLINE: '#315b88', ERROR: '#6b9dce',
};
const PULSE_RATES: Partial<Record<SystemState, number>> = {
  SEARCHING: 5, THINKING: 4.2, ANALYZING: 3.6, LISTENING: 2.4,
  SPEAKING: 2.8, CONNECTING: 1.9, BOOTING: 1.1, OFFLINE: 0.35, ERROR: 2.1,
};

// Every sector of a track shares one geometry and one draw call.
function segmentedTrack(radius: number, width: number, count: number, fill: number, phase = 0) {
  const vertices: number[] = [];
  const steps = Math.max(3, Math.ceil(TAU * fill / count / 0.035));
  const inner = radius - width / 2;
  const outer = radius + width / 2;
  for (let sector = 0; sector < count; sector++) {
    const start = sector / count * TAU + phase;
    for (let step = 0; step < steps; step++) {
      const a = start + step / steps * TAU / count * fill;
      const b = start + (step + 1) / steps * TAU / count * fill;
      const ax = Math.cos(a), ay = Math.sin(a), bx = Math.cos(b), by = Math.sin(b);
      vertices.push(
        inner * ax, inner * ay, 0, outer * ax, outer * ay, 0, outer * bx, outer * by, 0,
        inner * ax, inner * ay, 0, outer * bx, outer * by, 0, inner * bx, inner * by, 0,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function calibrationTicks(radius: number, count: number, length: number) {
  const vertices: number[] = [];
  for (let i = 0; i < count; i++) {
    const angle = i / count * TAU;
    const outer = radius + length * (i % 8 === 0 ? 2.3 : i % 2 === 0 ? 1.3 : 0.7);
    vertices.push(radius * Math.cos(angle), radius * Math.sin(angle), 0,
      outer * Math.cos(angle), outer * Math.sin(angle), 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function reticleGeometry() {
  const vertices: number[] = [];
  for (let i = 0; i < 4; i++) {
    const angle = i / 4 * TAU;
    const c = Math.cos(angle), s = Math.sin(angle);
    vertices.push(3.14 * c, 3.14 * s, 0, CORE_RADIUS * c, CORE_RADIUS * s, 0);
    vertices.push(3.26 * c - 0.06 * s, 3.26 * s + 0.06 * c, 0,
      3.26 * c + 0.06 * s, 3.26 * s - 0.06 * c, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function updateWaveform(geometry: THREE.BufferGeometry, index: number, time: number, low: number, high: number, level: number) {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < WAVE_POINTS; i++) {
    const angle = i / WAVE_POINTS * TAU;
    const bassWave = Math.sin(angle * (index + 2) - time * 3.5) * low * 0.22;
    const trebleWave = Math.sin(angle * (12 + index * 2) + time * 9) * high * 0.08;
    const voiceWave = Math.sin(angle * 8 - time * 4 + index) * level * 0.12;
    const radius = WAVE_RADII[index] + bassWave + trebleWave + voiceWave;
    position.setXY(i, Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  position.needsUpdate = true;
}

function normalizedSignal(value: number) {
  return Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0;
}

const apertureVertex = `
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vLocal;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = -viewPosition.xyz;
    vLocal = position;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const apertureFragment = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vLocal;
  void main() {
    float facing = clamp(abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0);
    float rim = pow(1.0 - facing, 3.1);
    float latitude = 1.0 - smoothstep(0.025, 0.08, abs(sin(vLocal.y * 16.0)));
    float meridian = 1.0 - smoothstep(0.02, 0.07, abs(sin(atan(vLocal.z, vLocal.x) * 8.0)));
    float alpha = (rim * 0.72 + latitude * (0.025 + rim * 0.11) + meridian * rim * 0.07) * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const haloVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const haloFragment = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float radius = length(vUv - 0.5) * 2.0;
    float innerDistance = (radius - 0.58) * 17.0;
    float outerDistance = (radius - 0.76) * 25.0;
    float inner = exp(-innerDistance * innerDistance);
    float outer = exp(-outerDistance * outerDistance);
    gl_FragColor = vec4(uColor, (inner * 0.13 + outer * 0.045) * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createCoreResources() {
  const meshMaterial = () => new THREE.MeshBasicMaterial({
    color: '#60dfff', transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  });
  const lineMaterial = () => new THREE.LineBasicMaterial({
    color: '#60dfff', transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const ice = meshMaterial(), accent = meshMaterial(), quiet = meshMaterial();
  const fine = lineMaterial(), brightLine = lineMaterial(), wire = lineMaterial();
  const waves = [lineMaterial(), lineMaterial(), lineMaterial()];
  const ripples = [meshMaterial(), meshMaterial()];
  ripples.forEach(material => { material.opacity = 0; });
  const aperture = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#b8f5ff') }, uOpacity: { value: 1 } },
    vertexShader: apertureVertex, fragmentShader: apertureFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const halo = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#27dfff') }, uOpacity: { value: 1 } },
    vertexShader: haloVertex, fragmentShader: haloFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const particles = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#ccffff') }, uOpacity: { value: 0.6 }, uSize: { value: 3 } },
    vertexShader: `
      uniform float uSize;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * clamp(15.0 / -viewPosition.z, 0.5, 2.0);
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        float radius = length(gl_PointCoord - 0.5);
        float alpha = 1.0 - smoothstep(0.08, 0.5, radius);
        gl_FragColor = vec4(uColor, alpha * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const ico = new THREE.IcosahedronGeometry(1.05, 1);
  const cage = new THREE.EdgesGeometry(ico);
  ico.dispose();
  const waveformGeometries = WAVE_RADII.map((_, index) => {
    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.BufferAttribute(new Float32Array(WAVE_POINTS * 3), 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', attribute);
    updateWaveform(geometry, index, 0, 0, 0, 0);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), CORE_RADIUS);
    return geometry;
  });
  const particleVertices = new Float32Array(84 * 3);
  for (let i = 0; i < 84; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const height = 1 - 2 * (i + 0.5) / 84;
    const radius = 2.7 + (i % 7) / 7 * 0.6;
    const spread = Math.sqrt(1 - height * height);
    particleVertices.set([Math.cos(angle) * spread * radius, height * radius, Math.sin(angle) * spread * radius], i * 3);
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particleVertices, 3));
  particleGeometry.computeBoundingSphere();

  const geometry = {
    sphere: new THREE.SphereGeometry(1.14, 48, 32), halo: new THREE.PlaneGeometry(4, 4), cage,
    iris: segmentedTrack(1.34, 0.16, 12, 0.76, 0.08), irisRim: segmentedTrack(1.19, 0.025, 1, 1),
    middle: segmentedTrack(1.88, 0.065, 48, 0.69), middleArcs: segmentedTrack(2.06, 0.025, 5, 0.8, 0.2),
    middleTicks: calibrationTicks(2.2, 96, 0.052), outer: segmentedTrack(3.02, 0.018, 4, 0.81, 0.15),
    brackets: segmentedTrack(3.15, 0.045, 4, 0.19, 0.64), outerTicks: calibrationTicks(2.84, 64, 0.042),
    reticle: reticleGeometry(), orbitTrack: segmentedTrack(2.62, 0.012, 1, 1),
    orbitSectors: segmentedTrack(2.68, 0.055, 3, 0.57, 0.3),
    ripple: segmentedTrack(1.2, 0.012, 1, 1), particles: particleGeometry,
  };
  const levels = [
    { material: ice, opacity: 0.82 }, { material: accent, opacity: 0.66 },
    { material: quiet, opacity: 0.27 }, { material: fine, opacity: 0.47 },
    { material: brightLine, opacity: 0.72 }, { material: wire, opacity: 0.14 },
    { material: waves[0], opacity: 0.55 }, { material: waves[1], opacity: 0.32 }, { material: waves[2], opacity: 0.24 },
  ];
  return { geometry, waveformGeometries, levels,
    materials: { ice, accent, quiet, fine, brightLine, wire, waves, ripples, aperture, halo, particles } };
}

export function HologramCore({
  systemState, audioLevel, bass = 0, treble = 0, hologramIntensity = 1,
  themeColor = '#0088ff', isSpatial = false, reducedMotion = false,
}: HologramProps) {
  const gestureState = useGestureEngine();
  const viewportWidth = useThree(state => state.viewport.width);
  const pixelRatio = useThree(state => state.viewport.dpr);
  const presentationScale = Math.min(0.94, viewportWidth * 0.88 / (CORE_RADIUS * 2));
  const resources = useMemo(createCoreResources, []);
  const { geometry, materials, waveformGeometries, levels } = resources;
  const groupRef = useRef<THREE.Group>(null);
  const structureRef = useRef<THREE.Group>(null);
  const irisRef = useRef<THREE.Group>(null);
  const middleRef = useRef<THREE.Group>(null);
  const orbitARef = useRef<THREE.Group>(null);
  const orbitBRef = useRef<THREE.Group>(null);
  const apertureRef = useRef<THREE.Mesh>(null);
  const cageRef = useRef<THREE.LineSegments>(null);
  const particlesRef = useRef<THREE.Points>(null);
  const ripplesRef = useRef<THREE.Group>(null);
  const pulseTimeRef = useRef(0);
  const bootProgressRef = useRef(systemState === 'BOOTING' ? 0 : 1);
  const spatialTransitionRef = useRef(isSpatial ? 1 : 0);
  const signalRef = useRef({ bass: 0, treble: 0, level: 0 });
  const waveformDirtyRef = useRef(false);

  useEffect(() => {
    // Shared resources have one owner, including on quiet-layout unmounts.
    return () => {
      Object.values(geometry).forEach(value => value.dispose());
      waveformGeometries.forEach(value => value.dispose());
      levels.forEach(({ material }) => material.dispose());
      materials.ripples.forEach(value => value.dispose());
      materials.aperture.dispose();
      materials.halo.dispose();
      materials.particles.dispose();
    };
  }, [resources]);

  useEffect(() => {
    // Keep the established state palette; ice light defines the aperture edge.
    const accent = new THREE.Color(STATE_COLORS[systemState] ?? themeColor);
    const ice = new THREE.Color('#ccffff').lerp(accent, 0.22);
    const brightness = Math.max(0, hologramIntensity);
    accent.multiplyScalar(brightness);
    ice.multiplyScalar(brightness);
    for (const material of [materials.accent, materials.quiet, materials.fine, materials.wire, materials.waves[1], materials.waves[2]]) {
      material.color.copy(accent);
    }
    for (const material of [materials.ice, materials.brightLine, materials.waves[0], ...materials.ripples]) {
      material.color.copy(ice);
    }
    materials.aperture.uniforms.uColor.value.copy(ice);
    materials.halo.uniforms.uColor.value.copy(accent).lerp(ice, 0.2);
    materials.particles.uniforms.uColor.value.copy(ice);
    materials.particles.uniforms.uSize.value = 2.5 * Math.min(pixelRatio, 2);
  }, [systemState, themeColor, hologramIntensity, pixelRatio, materials]);

  useEffect(() => {
    if (!reducedMotion) return;
    // A complete authored pose, including when reduced motion is enabled mid-frame.
    const visible = isSpatial ? 0 : 1;
    const opacity = systemState === 'OFFLINE' ? 0.52 : 0.94;
    spatialTransitionRef.current = isSpatial ? 1 : 0;
    bootProgressRef.current = 1;
    signalRef.current.bass = signalRef.current.treble = signalRef.current.level = 0;
    groupRef.current?.position.set(0, 0, 0);
    groupRef.current?.rotation.set(0, 0, 0);
    groupRef.current?.scale.setScalar(Math.max(0.001, presentationScale * hologramIntensity));
    if (structureRef.current) {
      structureRef.current.visible = !isSpatial;
      structureRef.current.scale.setScalar(visible);
    }
    irisRef.current?.rotation.set(0, 0, 0.12);
    middleRef.current?.rotation.set(0, 0, -0.08);
    orbitARef.current?.rotation.set(0.68, -0.3, 0.35);
    orbitBRef.current?.rotation.set(-0.92, 0.48, -0.52);
    cageRef.current?.rotation.set(0.2, 0.35, 0);
    apertureRef.current?.scale.setScalar(1);
    particlesRef.current?.rotation.set(0, 0, 0);
    for (const { material, opacity: base } of levels) material.opacity = base * opacity * visible;
    materials.aperture.uniforms.uOpacity.value = opacity * visible;
    materials.halo.uniforms.uOpacity.value = opacity * visible;
    materials.particles.uniforms.uOpacity.value = 0.5 * opacity * visible;
    materials.ripples.forEach(material => { material.opacity = 0; });
    ripplesRef.current?.children.forEach(ripple => { ripple.visible = false; });
    waveformGeometries.forEach((wave, index) => updateWaveform(wave, index, 0, 0, 0, 0));
    waveformDirtyRef.current = false;
  }, [reducedMotion, systemState, isSpatial, hologramIntensity, presentationScale, resources]);

  useFrame((state, frameDelta) => {
    if (reducedMotion) return;
    const delta = Math.min(frameDelta, 0.1);
    const time = state.clock.elapsedTime;
    const easing = 1 - Math.exp(-delta * 9);
    const transitionEasing = 1 - Math.exp(-delta * 3);
    pulseTimeRef.current += delta * (PULSE_RATES[systemState] ?? 1.35);
    bootProgressRef.current = THREE.MathUtils.lerp(bootProgressRef.current, systemState === 'BOOTING' ? 0 : 1, transitionEasing);
    spatialTransitionRef.current = THREE.MathUtils.lerp(spatialTransitionRef.current, isSpatial ? 1 : 0, transitionEasing);
    const collapse = 1 - spatialTransitionRef.current;
    const voiceActive = systemState === 'SPEAKING' || systemState === 'LISTENING';
    const signal = signalRef.current;
    signal.bass = THREE.MathUtils.lerp(signal.bass, voiceActive ? normalizedSignal(bass) : 0, easing);
    signal.treble = THREE.MathUtils.lerp(signal.treble, voiceActive ? normalizedSignal(treble) : 0, easing);
    signal.level = THREE.MathUtils.lerp(signal.level, voiceActive ? normalizedSignal(audioLevel) : 0, easing);
    const low = voiceActive ? signal.bass : 0;
    const high = voiceActive ? signal.treble : 0;
    const level = voiceActive ? signal.level : 0;
    const momentum = Math.min(1, (Math.abs(gestureState.rot.x) + Math.abs(gestureState.rot.y)) * 0.1);
    const proximity = Math.max(0, 1 - Math.hypot(state.pointer.x, state.pointer.y) * 0.8);
    const visibility = (systemState === 'OFFLINE' ? 0.42 : 1) * bootProgressRef.current * collapse;
    const illumination = visibility * (0.88 + Math.sin(pulseTimeRef.current) * 0.06 + proximity * 0.1 + level * 0.18);
    if (groupRef.current) {
      groupRef.current.position.set(gestureState.pos.x, gestureState.pos.y, 0);
      groupRef.current.rotation.set(gestureState.rot.x, gestureState.rot.y, gestureState.rot.z);
      groupRef.current.scale.setScalar(Math.max(0.001, presentationScale * hologramIntensity * bootProgressRef.current * gestureState.scale.current));
    }
    if (structureRef.current) {
      structureRef.current.scale.setScalar(collapse);
      structureRef.current.visible = collapse > 0.002;
    }
    const processing = systemState === 'THINKING' || systemState === 'ANALYZING' || systemState === 'SEARCHING';
    const speed = systemState === 'SEARCHING' ? 3 : processing ? 2.5 : systemState === 'OFFLINE' ? 0.12 : 0.6 + low + level * 0.5 + momentum;
    if (irisRef.current) irisRef.current.rotation.z += delta * speed * 0.16;
    if (middleRef.current) middleRef.current.rotation.z -= delta * speed * 0.075;
    if (orbitARef.current) orbitARef.current.rotation.z += delta * speed * 0.11;
    if (orbitBRef.current) orbitBRef.current.rotation.z -= delta * speed * 0.09;
    if (cageRef.current) {
      cageRef.current.rotation.y += delta * speed * 0.12;
      cageRef.current.rotation.x += delta * 0.035;
    }
    apertureRef.current?.scale.setScalar(1 + low * 0.07 + level * 0.035);
    for (const { material, opacity } of levels) material.opacity = Math.min(1, opacity * illumination);
    materials.aperture.uniforms.uOpacity.value = illumination * (1 + level * 0.28);
    materials.halo.uniforms.uOpacity.value = illumination * (1 + low * 0.4);
    materials.particles.uniforms.uOpacity.value = (0.46 + high * 0.24) * visibility;
    if (particlesRef.current) particlesRef.current.rotation.y += delta * (processing ? 0.12 : 0.025 + high * 0.12);
    const hasVoiceSignal = low > 0.0001 || high > 0.0001 || level > 0.0001;
    if (hasVoiceSignal || waveformDirtyRef.current) {
      for (let index = 0; index < waveformGeometries.length; index++) {
        updateWaveform(waveformGeometries[index], index, time,
          hasVoiceSignal ? low : 0, hasVoiceSignal ? high : 0, hasVoiceSignal ? level : 0);
      }
      waveformDirtyRef.current = hasVoiceSignal;
    }
    if (ripplesRef.current) {
      for (let index = 0; index < 2; index++) {
        const ripple = ripplesRef.current.children[index];
        const material = materials.ripples[index];
        if (systemState === 'SPEAKING' && level > 0.05) {
          const cycle = (time * 0.7 + index * 0.5) % 1;
          ripple.scale.setScalar(1 + cycle * 1.35);
          material.opacity = (1 - cycle) * level * visibility * 0.65;
        } else {
          material.opacity = THREE.MathUtils.lerp(material.opacity, 0, easing);
        }
        ripple.visible = material.opacity > 0.001;
      }
    }
  });

  return (
    <group ref={groupRef} dispose={null} scale={presentationScale * hologramIntensity}>
      <group ref={structureRef} visible={!isSpatial}>
        <mesh geometry={geometry.halo} material={materials.halo} position={[0, 0, -0.15]} />
        <mesh ref={apertureRef} geometry={geometry.sphere} material={materials.aperture} />
        <lineSegments ref={cageRef} geometry={geometry.cage} material={materials.wire} rotation={[0.2, 0.35, 0]} />
        <group ref={irisRef} rotation={[0, 0, 0.12]}>
          <mesh geometry={geometry.iris} material={materials.ice} />
          <mesh geometry={geometry.irisRim} material={materials.accent} />
        </group>
        <group ref={middleRef} rotation={[0, 0, -0.08]}>
          <mesh geometry={geometry.middle} material={materials.accent} />
          <mesh geometry={geometry.middleArcs} material={materials.ice} />
          <lineSegments geometry={geometry.middleTicks} material={materials.fine} />
        </group>
        <mesh geometry={geometry.outer} material={materials.quiet} />
        <mesh geometry={geometry.brackets} material={materials.accent} />
        <lineSegments geometry={geometry.outerTicks} material={materials.fine} />
        <lineSegments geometry={geometry.reticle} material={materials.brightLine} />
        <group ref={orbitARef} rotation={[0.68, -0.3, 0.35]}>
          <mesh geometry={geometry.orbitTrack} material={materials.quiet} />
          <mesh geometry={geometry.orbitSectors} material={materials.ice} />
        </group>
        <group ref={orbitBRef} rotation={[-0.92, 0.48, -0.52]} scale={1.045}>
          <mesh geometry={geometry.orbitTrack} material={materials.quiet} />
          <mesh geometry={geometry.orbitSectors} material={materials.accent} />
        </group>
        <lineLoop geometry={waveformGeometries[0]} material={materials.waves[0]} />
        <lineLoop geometry={waveformGeometries[1]} material={materials.waves[1]} rotation={[0.42, 0.72, 0.3]} />
        <lineLoop geometry={waveformGeometries[2]} material={materials.waves[2]} rotation={[1.04, -0.55, -0.2]} />
        <group ref={ripplesRef}>
          <mesh geometry={geometry.ripple} material={materials.ripples[0]} visible={false} />
          <mesh geometry={geometry.ripple} material={materials.ripples[1]} visible={false} />
        </group>
        <points ref={particlesRef} geometry={geometry.particles} material={materials.particles} />
      </group>
    </group>
  );
}
