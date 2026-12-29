"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Byte } from "./Byte";
import { Director } from "./Director";
import { live } from "./live";
import { Ridges } from "./Ridges";
import { stage } from "./stage";

/**
 * Renders by hand, so the GPU rests whenever no 3D is on screen, and stops altogether on pages
 * without any. Shaders are compiled in the background first, so the page stays responsive.
 */
function Renderer() {
  const invalidate = useThree((state) => state.invalidate);
  const compiling = useRef(false);
  useEffect(() => {
    stage.wake = invalidate;
    invalidate();
    return () => void (stage.wake = () => {});
  }, [invalidate]);
  useFrame(({ gl, scene, camera }) => {
    if (stage.slots.size) invalidate();
    if (!stage.ready) {
      if (compiling.current) return;
      compiling.current = true;
      const done = () => {
        stage.ready = true;
        document.documentElement.classList.add("stage-ready");
        invalidate();
      };
      gl.compileAsync(scene, camera).then(done, done);
      return;
    }
    gl.domElement.style.visibility = live.anything ? "visible" : "hidden";
    if (live.anything) gl.render(scene, camera);
  }, 1);
  return null;
}

type V3 = [number, number, number];
/** Soft boxes round a dark room: where, how it is turned, its size and how bright. */
const LIGHTS: [V3, V3, [number, number], number][] = [
  [[0, 6, 1], [Math.PI / 2, 0, 0], [9, 6], 3.2],
  [[-6, 1.5, 3], [0, Math.PI / 2.4, 0], [3, 7], 2.6],
  [[6, 0.5, 2], [0, -Math.PI / 2.2, 0], [1.4, 7], 1.5],
  [[2.5, 2.5, 7], [0, Math.PI, 0], [3, 1.2], 1.1],
  [[0, -5, 0], [-Math.PI / 2, 0, 0], [12, 12], 0],
];

/** The room, photographed once, for the reflections in the chrome. */
function photograph(gl: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color("#3b3b3b");
  const plane = new THREE.PlaneGeometry();
  const paints = LIGHTS.map(([at, turned, [w, h], bright]) => {
    const paint = new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(bright), side: THREE.DoubleSide, toneMapped: false });
    const box = new THREE.Mesh(plane, paint);
    box.position.set(...at);
    box.rotation.set(...turned);
    box.scale.set(w, h, 1);
    room.add(box);
    return paint;
  });
  const maker = new THREE.PMREMGenerator(gl);
  const photo = maker.fromScene(room, 0, 0.1, 100);
  maker.dispose();
  plane.dispose();
  paints.forEach((paint) => paint.dispose());
  return photo;
}

function Studio() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  useEffect(() => {
    let photo: THREE.WebGLRenderTarget | undefined;
    // If the graphics driver resets, the photograph is lost, so take another.
    const take = () => {
      photo?.dispose();
      photo = photograph(gl);
      scene.environment = photo.texture;
    };
    take();
    const canvas = gl.domElement;
    canvas.addEventListener("webglcontextrestored", take);
    return () => {
      canvas.removeEventListener("webglcontextrestored", take);
      photo?.dispose();
    };
  }, [gl, scene]);
  return (
    <directionalLight position={[-3, 5.5, 5]} intensity={1.25} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0006} shadow-normalBias={0.02} shadow-radius={6}>
      <orthographicCamera attach="shadow-camera" args={[-5, 5, 4, -4, 0.1, 20]} />
    </directionalLight>
  );
}

export default function Scene() {
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      stage.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      stage.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
      stage.pointer.seen = true;
      stage.pointer.last = performance.now();
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return (
    <Canvas
      className="stage-canvas"
      style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
      frameloop="demand"
      camera={{ position: [0, 0, 12], fov: 24, near: 1, far: 90 }}
      dpr={[1.25, 1.75]}
      shadows={{ type: THREE.PCFShadowMap }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1 }}
      aria-hidden
    >
      <Director />
      <Studio />
      <Byte />
      {/* After Byte, so lines on the hoodie follow this frame's movement. */}
      <Ridges />
      <Renderer />
    </Canvas>
  );
}
