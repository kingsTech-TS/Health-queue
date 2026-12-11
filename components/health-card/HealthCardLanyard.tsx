"use client";

// 3D lanyard health card, modelled on the React Bits "Lanyard" component
// (react-three-fiber + rapier rope physics + meshline band). Instead of a GLB
// model, the card is built from geometry and its faces are drawn on canvases
// from the student's health card data.

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, extend, useFrame, type ThreeElement, type ThreeEvent } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import {
  BallCollider,
  CuboidCollider,
  Physics,
  RigidBody,
  useRopeJoint,
  useSphericalJoint,
  type RapierRigidBody,
  type RigidBodyProps,
} from "@react-three/rapier";
import { MeshLineGeometry, MeshLineMaterial } from "meshline";
import * as THREE from "three";

extend({ MeshLineGeometry, MeshLineMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    meshLineGeometry: ThreeElement<typeof MeshLineGeometry>;
    meshLineMaterial: Omit<ThreeElement<typeof MeshLineMaterial>, "args">;
  }
}

export interface LanyardCardData {
  registration_number?: string;
  hc_number?: string;
  surname?: string;
  other_names?: string;
  matric_number?: string;
  faculty?: string;
  department?: string;
  passport_url?: string;
  signature_url?: string;
}

const TEAL = "#087e78";
const TEAL_DARK = "#05605b";

// Card size in world units (matches the physics collider below).
const CARD_W = 2.4;
const CARD_H = 3.375;
const CARD_DEPTH = 0.02;
const CARD_RADIUS = 0.14;
// Where the band attaches, above the card's centre.
const CLIP_ANCHOR = CARD_H / 2 + 0.45;
const ROPE_SEGMENT = 0.8;

type RopeBody = RapierRigidBody & { lerped?: THREE.Vector3 };

export default function HealthCardLanyard({ data }: { data: LanyardCardData }) {
  return (
    <Canvas
      camera={{ position: [0, 0, 20], fov: 20 }}
      dpr={[1, 2]}
      flat
      gl={{ alpha: true, antialias: true }}
      onCreated={({ gl }) => gl.setClearColor(new THREE.Color(0x000000), 0)}
    >
      <ambientLight intensity={Math.PI} />
      <Physics gravity={[0, -40, 0]} timeStep={1 / 60}>
        <Band data={data} />
      </Physics>
      <Environment blur={0.75}>
        <Lightformer intensity={2} color="white" position={[0, -1, 5]} rotation={[0, 0, Math.PI / 3]} scale={[100, 0.1, 1]} />
        <Lightformer intensity={3} color="white" position={[-1, -1, 1]} rotation={[0, 0, Math.PI / 3]} scale={[100, 0.1, 1]} />
        <Lightformer intensity={3} color="white" position={[1, 1, 1]} rotation={[0, 0, Math.PI / 3]} scale={[100, 0.1, 1]} />
        <Lightformer intensity={10} color="white" position={[-10, 0, 14]} rotation={[0, Math.PI / 2, Math.PI / 3]} scale={[100, 10, 1]} />
      </Environment>
    </Canvas>
  );
}

function Band({ data, maxSpeed = 50, minSpeed = 0 }: { data: LanyardCardData; maxSpeed?: number; minSpeed?: number }) {
  const band = useRef<THREE.Mesh<MeshLineGeometry, MeshLineMaterial>>(null);
  const fixed = useRef<RopeBody>(null!);
  const j1 = useRef<RopeBody>(null!);
  const j2 = useRef<RopeBody>(null!);
  const j3 = useRef<RopeBody>(null!);
  const card = useRef<RopeBody>(null!);

  const [vec] = useState(() => new THREE.Vector3());
  const [ang] = useState(() => new THREE.Vector3());
  const [rot] = useState(() => new THREE.Vector3());
  const [dir] = useState(() => new THREE.Vector3());

  const segmentProps: RigidBodyProps = {
    type: "dynamic",
    canSleep: true,
    colliders: false,
    angularDamping: 4,
    linearDamping: 4,
  };

  const [curve] = useState(() => {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    c.curveType = "chordal";
    return c;
  });
  const [dragged, drag] = useState<false | THREE.Vector3>(false);
  const [hovered, hover] = useState(false);
  const [isSmall, setIsSmall] = useState(() => typeof window !== "undefined" && window.innerWidth < 1024);

  const bandTexture = useMemo(() => createBandTexture(), []);
  const { front, back } = useCardTextures(data);
  const geometries = useMemo(() => createCardGeometries(), []);

  useRopeJoint(fixed, j1, [[0, 0, 0], [0, 0, 0], ROPE_SEGMENT]);
  useRopeJoint(j1, j2, [[0, 0, 0], [0, 0, 0], ROPE_SEGMENT]);
  useRopeJoint(j2, j3, [[0, 0, 0], [0, 0, 0], ROPE_SEGMENT]);
  useSphericalJoint(j3, card, [[0, 0, 0], [0, CLIP_ANCHOR, 0]]);

  useEffect(() => {
    if (!hovered) return;
    document.body.style.cursor = dragged ? "grabbing" : "grab";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered, dragged]);

  useEffect(() => {
    const handleResize = () => setIsSmall(window.innerWidth < 1024);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useFrame((state, delta) => {
    if (dragged) {
      vec.set(state.pointer.x, state.pointer.y, 0.5).unproject(state.camera);
      dir.copy(vec).sub(state.camera.position).normalize();
      vec.add(dir.multiplyScalar(state.camera.position.length()));
      [card, j1, j2, j3, fixed].forEach((ref) => ref.current?.wakeUp());
      card.current?.setNextKinematicTranslation({ x: vec.x - dragged.x, y: vec.y - dragged.y, z: vec.z - dragged.z });
    }
    if (fixed.current && band.current) {
      // Smooth the middle joints so the band doesn't jitter.
      [j1, j2].forEach((ref) => {
        if (!ref.current.lerped) ref.current.lerped = new THREE.Vector3().copy(ref.current.translation());
        const clampedDistance = Math.max(0.1, Math.min(1, ref.current.lerped.distanceTo(ref.current.translation())));
        ref.current.lerped.lerp(ref.current.translation(), delta * (minSpeed + clampedDistance * (maxSpeed - minSpeed)));
      });
      curve.points[0].copy(j3.current.translation());
      curve.points[1].copy(j2.current.lerped!);
      curve.points[2].copy(j1.current.lerped!);
      curve.points[3].copy(fixed.current.translation());
      band.current.geometry.setPoints(curve.getPoints(32));
      // Gently turn the card back to face the viewer.
      ang.copy(card.current.angvel());
      rot.copy(card.current.rotation());
      card.current.setAngvel({ x: ang.x, y: ang.y - rot.y * 0.25, z: ang.z }, true);
    }
  });

  const cardMaterialProps = {
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
    roughness: 0.7,
    metalness: 0,
    envMapIntensity: 0.35,
  };

  return (
    <>
      <group position={[0, 3.3, 0]}>
        <RigidBody ref={fixed} {...segmentProps} type="fixed" />
        <RigidBody position={[0.5, 0, 0]} ref={j1} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody position={[1, 0, 0]} ref={j2} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody position={[1.5, 0, 0]} ref={j3} {...segmentProps}>
          <BallCollider args={[0.1]} />
        </RigidBody>
        <RigidBody position={[2, 0, 0]} ref={card} {...segmentProps} type={dragged ? "kinematicPosition" : "dynamic"}>
          <CuboidCollider args={[CARD_W / 2, CARD_H / 2, 0.01]} />
          <group
            onPointerOver={() => hover(true)}
            onPointerOut={() => hover(false)}
            onPointerUp={(e: ThreeEvent<PointerEvent>) => {
              (e.target as unknown as Element).releasePointerCapture(e.pointerId);
              drag(false);
            }}
            onPointerDown={(e: ThreeEvent<PointerEvent>) => {
              (e.target as unknown as Element).setPointerCapture(e.pointerId);
              drag(new THREE.Vector3().copy(e.point).sub(vec.copy(card.current.translation())));
            }}
          >
            {/* Card edge */}
            <mesh geometry={geometries.body}>
              <meshPhysicalMaterial color="#f1f5f4" {...cardMaterialProps} />
            </mesh>
            {/* Faces */}
            <mesh geometry={geometries.front} position={[0, 0, CARD_DEPTH / 2 + 0.0005]}>
              <meshPhysicalMaterial map={front} map-anisotropy={16} {...cardMaterialProps} />
            </mesh>
            <mesh geometry={geometries.back} position={[0, 0, -CARD_DEPTH / 2 - 0.0005]}>
              <meshPhysicalMaterial map={back} map-anisotropy={16} {...cardMaterialProps} />
            </mesh>
            {/* Metal clip joining the card to the band */}
            <mesh position={[0, CARD_H / 2 + 0.09, 0]}>
              <boxGeometry args={[0.5, 0.24, 0.07]} />
              <meshStandardMaterial color="#c7ccd1" metalness={1} roughness={0.3} />
            </mesh>
            <mesh position={[0, CARD_H / 2 + 0.32, 0]}>
              <torusGeometry args={[0.13, 0.032, 12, 32]} />
              <meshStandardMaterial color="#c7ccd1" metalness={1} roughness={0.3} />
            </mesh>
          </group>
        </RigidBody>
      </group>
      <mesh ref={band}>
        <meshLineGeometry />
        <meshLineMaterial
          color="white"
          depthTest={false}
          resolution={isSmall ? new THREE.Vector2(1000, 2000) : new THREE.Vector2(1000, 1000)}
          useMap={1}
          map={bandTexture}
          repeat={new THREE.Vector2(-4, 1)}
          lineWidth={1}
        />
      </mesh>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

function roundedRectShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// ShapeGeometry UVs are raw shape coordinates; remap them to 0..1.
function normalizeUVs(geometry: THREE.BufferGeometry, w: number, h: number) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;
}

function createCardGeometries() {
  const shape = roundedRectShape(CARD_W, CARD_H, CARD_RADIUS);

  const body = new THREE.ExtrudeGeometry(shape, { depth: CARD_DEPTH, bevelEnabled: false, curveSegments: 12 });
  body.translate(0, 0, -CARD_DEPTH / 2);

  const front = new THREE.ShapeGeometry(shape, 12);
  normalizeUVs(front, CARD_W, CARD_H);

  const back = new THREE.ShapeGeometry(shape, 12);
  normalizeUVs(back, CARD_W, CARD_H);
  back.rotateY(Math.PI); // face backwards; text still reads correctly from behind

  return { body, front, back };
}

/* ------------------------------------------------------------------ */
/* Textures                                                            */
/* ------------------------------------------------------------------ */

// Teal strap with white edge stripes and a repeated (mirror-safe) medical cross.
function createBandTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = TEAL;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(0, 10, c.width, 6);
  ctx.fillRect(0, c.height - 16, c.width, 6);
  const crossAt = (cx: number) => {
    ctx.fillRect(cx - 22, 56, 44, 16);
    ctx.fillRect(cx - 8, 42, 16, 44);
  };
  crossAt(128);
  crossAt(384);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  return tex;
}

function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    // Needed so drawing the photo doesn't taint the canvas (Cloudinary sends CORS headers).
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Owns the two canvases (and their textures) the card faces are drawn on.
class CardFaces {
  private frontCanvas = CardFaces.makeCanvas();
  private backCanvas = CardFaces.makeCanvas();
  readonly front = CardFaces.makeTexture(this.frontCanvas);
  readonly back = CardFaces.makeTexture(this.backCanvas);

  private static makeCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = FACE_W * FACE_SCALE;
    canvas.height = FACE_H * FACE_SCALE;
    return canvas;
  }

  private static makeTexture(canvas: HTMLCanvasElement) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    return tex;
  }

  paint(data: LanyardCardData, passport: HTMLImageElement | null, signature: HTMLImageElement | null) {
    const fontFamily = getComputedStyle(document.body).fontFamily || "sans-serif";
    drawFront(this.frontCanvas, data, passport, fontFamily);
    drawBack(this.backCanvas, data, signature, fontFamily);
    this.front.needsUpdate = true;
    this.back.needsUpdate = true;
  }

  dispose() {
    this.front.dispose();
    this.back.dispose();
  }
}

function useCardTextures(data: LanyardCardData) {
  const [faces] = useState(() => new CardFaces());

  useEffect(() => {
    let cancelled = false;
    // Paint immediately, then again once fonts and images are ready.
    faces.paint(data, null, null);
    Promise.all([document.fonts.ready, loadImage(data.passport_url), loadImage(data.signature_url)]).then(
      ([, passport, signature]) => {
        if (!cancelled) faces.paint(data, passport, signature);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [data, faces]);

  useEffect(() => () => faces.dispose(), [faces]);

  return { front: faces.front, back: faces.back };
}

/* ------------------------------------------------------------------ */
/* Card face drawing                                                   */
/* ------------------------------------------------------------------ */

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draws text centred at x, shrinking the font until it fits maxWidth.
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight: number,
  fontFamily: string,
  tracking = 0
) {
  let s = size;
  const apply = () => {
    ctx.font = `${weight} ${s}px ${fontFamily}`;
    ctx.letterSpacing = `${tracking * s}px`;
  };
  apply();
  while (ctx.measureText(text).width > maxWidth && s > 10) {
    s -= 1;
    apply();
  }
  ctx.fillText(text, x, y);
  ctx.letterSpacing = "0px";
}

function heartbeat(ctx: CanvasRenderingContext2D, y: number, width: number, amp: number) {
  const pts: [number, number][] = [
    [0, 0], [0.38, 0], [0.42, -0.3], [0.46, 0.25], [0.5, -1], [0.55, 0.9], [0.6, -0.35], [0.64, 0], [1, 0],
  ];
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    const X = px * width;
    const Y = y + py * amp;
    if (i === 0) ctx.moveTo(X, Y);
    else ctx.lineTo(X, Y);
  });
}

function coverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

// Card faces are laid out in a 1024 x 1440 design space and rendered at
// FACE_SCALE x that resolution so text stays sharp when the card is close.
const FACE_W = 1024;
const FACE_H = 1440;
const FACE_SCALE = 1.5;

function prepareFace(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(FACE_SCALE, 0, 0, FACE_SCALE, 0, 0);
  ctx.clearRect(0, 0, FACE_W, FACE_H);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  return ctx;
}

function drawFront(canvas: HTMLCanvasElement, data: LanyardCardData, passport: HTMLImageElement | null, font: string) {
  const ctx = prepareFace(canvas);
  const W = FACE_W;
  const H = FACE_H;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Header band
  const headerH = 290;
  ctx.fillStyle = TEAL;
  ctx.fillRect(0, 0, W, headerH);
  // Lanyard slot
  ctx.fillStyle = TEAL_DARK;
  roundRect(ctx, W / 2 - 100, 36, 200, 34, 17);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  fitText(ctx, "EKITI STATE UNIVERSITY", W / 2, 165, W - 100, 66, 800, font, 0.04);
  fitText(ctx, "UNIVERSITY HEALTH SERVICES", W / 2, 240, W - 100, 40, 600, font, 0.1);

  // Passport photo
  const photoW = 380;
  const photoH = 450;
  const photoX = (W - photoW) / 2;
  const photoY = headerH + 40;
  ctx.save();
  roundRect(ctx, photoX, photoY, photoW, photoH, 40);
  ctx.clip();
  ctx.fillStyle = "#e6f2f1";
  ctx.fillRect(photoX, photoY, photoW, photoH);
  if (passport) {
    coverImage(ctx, passport, photoX, photoY, photoW, photoH);
  } else {
    ctx.fillStyle = TEAL;
    fitText(ctx, "PASSPORT PHOTO", W / 2, photoY + photoH / 2 + 14, photoW - 40, 36, 700, font, 0.06);
  }
  ctx.restore();
  ctx.lineWidth = 12;
  ctx.strokeStyle = TEAL;
  roundRect(ctx, photoX, photoY, photoW, photoH, 40);
  ctx.stroke();

  // Name
  ctx.fillStyle = "#0b1220";
  fitText(ctx, (data.surname || "STUDENT").toUpperCase(), W / 2, photoY + photoH + 100, W - 90, 92, 800, font, 0.01);
  ctx.fillStyle = "#1e293b";
  fitText(ctx, (data.other_names || "").toUpperCase(), W / 2, photoY + photoH + 165, W - 90, 54, 600, font, 0.02);

  // Details: 2 x 2 grid, label above value
  const cells: [string, string][] = [
    ["H.C. NUMBER", data.hc_number || "—"],
    ["REG. NUMBER", data.registration_number || "—"],
    ["FACULTY", data.faculty || "—"],
    ["DEPARTMENT", data.department || "—"],
  ];
  const gridTop = photoY + photoH + 220;
  const colW = (W - 120) / 2;
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(60, gridTop - 8);
  ctx.lineTo(W - 60, gridTop - 8);
  ctx.stroke();
  cells.forEach(([label, value], i) => {
    const cx = 60 + colW * (i % 2) + colW / 2;
    const cy = gridTop + Math.floor(i / 2) * 135;
    ctx.fillStyle = TEAL;
    fitText(ctx, label, cx, cy + 44, colW - 30, 30, 800, font, 0.08);
    ctx.fillStyle = "#0b1220";
    fitText(ctx, value, cx, cy + 100, colW - 30, 48, 700, font, 0);
  });

  // Footer band
  const footerH = 120;
  ctx.fillStyle = TEAL;
  ctx.fillRect(0, H - footerH, W, footerH);
  ctx.fillStyle = "#ffffff";
  fitText(ctx, "REGISTRATION CARD", W / 2, H - footerH / 2 + 17, W - 100, 50, 800, font, 0.16);
}

function drawBack(canvas: HTMLCanvasElement, data: LanyardCardData, signature: HTMLImageElement | null, font: string) {
  const ctx = prepareFace(canvas);
  const W = FACE_W;
  const H = FACE_H;

  ctx.fillStyle = TEAL;
  ctx.fillRect(0, 0, W, H);

  // Lanyard slot
  ctx.fillStyle = TEAL_DARK;
  roundRect(ctx, W / 2 - 90, 34, 180, 30, 15);
  ctx.fill();

  // Decorative dotted rings
  ctx.setLineDash([4, 10]);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W - 120, 200, 90, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(120, H - 330, 90, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Heartbeat line
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  heartbeat(ctx, H * 0.3, W, 110);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  fitText(ctx, "HEALTH CENTER", W / 2, H * 0.47, W - 100, 96, 800, font, 0.08);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  fitText(ctx, "REGISTRATION CARD", W / 2, H * 0.47 + 70, W - 100, 42, 700, font, 0.2);

  // Notice, wrapped
  ctx.font = `600 34px ${font}`;
  ctx.letterSpacing = "2px";
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  const words = "KEEP THIS CARD CAREFULLY AND BRING IT WITH YOU WHENEVER YOU COME FOR TREATMENT".split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > W - 140 && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.6 + i * 50));
  ctx.letterSpacing = "0px";

  // Identifiers
  const infoY = H * 0.6 + lines.length * 50 + 50;
  ctx.fillStyle = "#ffffff";
  fitText(ctx, `H.C. ${data.hc_number || "—"}`, W / 2, infoY, W - 120, 46, 800, font, 0.04);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  fitText(ctx, `MATRIC ${data.matric_number || data.registration_number || "—"}`, W / 2, infoY + 58, W - 120, 36, 600, font, 0.04);

  // Signature panel
  const sigW = W * 0.6;
  const sigH = 130;
  const sigX = (W - sigW) / 2;
  const sigY = H - sigH - 110;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, sigX, sigY, sigW, sigH, 18);
  ctx.fill();
  if (signature) {
    const scale = Math.min((sigW - 40) / signature.width, (sigH - 30) / signature.height);
    const dw = signature.width * scale;
    const dh = signature.height * scale;
    ctx.drawImage(signature, sigX + (sigW - dw) / 2, sigY + (sigH - dh) / 2, dw, dh);
  }
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  fitText(ctx, "HRO / SIGNATURE", W / 2, H - 55, W - 120, 32, 700, font, 0.14);
}
