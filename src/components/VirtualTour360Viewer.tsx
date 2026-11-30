import {
  ChevronDown,
  ChevronUp,
  Compass,
  Expand,
  MapPin,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { TourHotspot, Unit, VirtualTourRoom } from '../types';

interface ProjectedHotspot {
  hotspot: TourHotspot;
  x: number;
  y: number;
  visible: boolean;
}

interface VirtualTour360ViewerProps {
  unit: Unit;
  initialRoomId?: string;
  isFullscreenModal?: boolean;
  onToggleFullscreen?: () => void;
  onCloseModal?: () => void;
  onRequestSchedule?: (unitName: string) => void;
}

// Reusable math objects outside animation loop (zero GC churn)
const _projVec = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _toHotspot = new THREE.Vector3();

function sphericalToWorld(yawDeg: number, pitchDeg: number, radius = 420): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - pitchDeg);
  const theta = THREE.MathUtils.degToRad(yawDeg);
  return new THREE.Vector3(
    radius * Math.sin(phi) * Math.sin(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.cos(theta),
  );
}

function buildSeamlessPanoramaCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const halfW = width / 2;
  ctx.drawImage(img, 0, 0, halfW, height);
  ctx.save();
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(img, 0, 0, halfW, height);
  ctx.restore();
  return canvas;
}

export function VirtualTour360Viewer({
  unit,
  initialRoomId,
  isFullscreenModal = false,
  onToggleFullscreen,
  onCloseModal,
  onRequestSchedule,
}: VirtualTour360ViewerProps) {
  const rooms = unit.virtualTourRooms;
  const [activeRoomId, setActiveRoomId] = useState<string>(
    initialRoomId || rooms[0]?.roomId || '',
  );
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [fov, setFov] = useState<number>(72);
  const [hudCollapsed, setHudCollapsed] = useState<boolean>(false);
  const [showFloorplan, setShowFloorplan] = useState<boolean>(false);
  const [isLoadingRoom, setIsLoadingRoom] = useState<boolean>(true);
  const [webglFallback, setWebglFallback] = useState<boolean>(false);
  const [projectedHotspots, setProjectedHotspots] = useState<ProjectedHotspot[]>([]);
  const [fallbackOffsetX, setFallbackOffsetX] = useState<number>(0);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<{
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    sphereMat: THREE.MeshBasicMaterial;
    renderer: THREE.WebGLRenderer;
    requestRender: () => void;
    targetFov: number;
  } | null>(null);

  const activeRoom: VirtualTourRoom | undefined = useMemo(
    () => rooms.find((r) => r.roomId === activeRoomId) || rooms[0],
    [rooms, activeRoomId],
  );

  const activeRoomRef = useRef<VirtualTourRoom | undefined>(activeRoom);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const fovRef = useRef<number>(fov);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (sceneRef.current) {
      sceneRef.current.controls.autoRotate = autoRotate;
      sceneRef.current.requestRender();
    }
  }, [autoRotate]);

  useEffect(() => {
    fovRef.current = fov;
    if (sceneRef.current) {
      sceneRef.current.targetFov = fov;
      sceneRef.current.requestRender();
    }
  }, [fov]);

  useEffect(() => {
    if (initialRoomId && rooms.some((r) => r.roomId === initialRoomId)) {
      setActiveRoomId(initialRoomId);
      return;
    }
    setActiveRoomId((prev) => {
      if (prev && rooms.some((r) => r.roomId === prev)) {
        return prev;
      }
      return rooms[0]?.roomId || '';
    });
  }, [unit.id, initialRoomId, rooms]);

  // Initialize Three.js Spherical Panorama Engine once
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      setIsLoadingRoom(false);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    const width = mountEl.clientWidth || 800;
    const height = mountEl.clientHeight || 500;
    renderer.setSize(width, height);
    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1c1b18);

    const camera = new THREE.PerspectiveCamera(fovRef.current, width / height, 1, 1200);
    camera.position.set(0, 0, 0.1);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.rotateSpeed = -0.38;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
    controls.autoRotateSpeed = 0.45;
    controls.minPolarAngle = THREE.MathUtils.degToRad(32);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(148);
    controls.target.set(0, 0, 0);

    // Inverted sphere for 360° viewing from interior
    const sphereGeo = new THREE.SphereGeometry(500, 64, 40);
    sphereGeo.scale(-1, 1, 1);

    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
    scene.add(sphereMesh);

    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastClock = performance.now();

    const updateHotspotProjections = () => {
      const room = activeRoomRef.current;
      if (!room || !mountEl) return;
      const w = mountEl.clientWidth;
      const h = mountEl.clientHeight;
      camera.getWorldDirection(_camDir);

      const nextProjected: ProjectedHotspot[] = room.hotspots.map((hotspot) => {
        const worldPos = sphericalToWorld(hotspot.yawDeg, hotspot.pitchDeg);
        _toHotspot.copy(worldPos).normalize();
        const dot = _camDir.dot(_toHotspot);
        _projVec.copy(worldPos).project(camera);

        const x = ((_projVec.x + 1) / 2) * w;
        const y = ((-_projVec.y + 1) / 2) * h;
        const visible = dot > 0.18 && x > 40 && x < w - 40 && y > 40 && y < h - 90;
        return { hotspot, x, y, visible };
      });
      setProjectedHotspots(nextProjected);
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastClock) / 1000);
        lastClock = now;

        const targetFov = sceneRef.current?.targetFov ?? fovRef.current;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 8, dt);
          camera.updateProjectionMatrix();
          renderDirty = true;
        }

        controls.update();
        renderer.render(scene, camera);
        updateHotspotProjections();

        const done = () => {
          renderBusy = false;
          if ((renderDirty || (!isSoftwareGl && autoRotateRef.current)) && !disposed) {
            requestRender();
          }
        };
        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    };

    sceneRef.current = {
      camera,
      controls,
      sphereMat,
      renderer,
      requestRender,
      targetFov: fovRef.current,
    };

    controls.addEventListener('change', () => {
      requestRender();
    });

    const handleResize = () => {
      if (!mountEl || disposed) return;
      const w = mountEl.clientWidth || 800;
      const h = mountEl.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mountEl);

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      setFov((prev) => THREE.MathUtils.clamp(prev + (e.deltaY > 0 ? 4 : -4), 42, 92));
    };
    mountEl.addEventListener('wheel', handleWheel, { passive: false });

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      mountEl.removeEventListener('wheel', handleWheel);
      controls.dispose();
      sphereGeo.dispose();
      if (sphereMat.map) sphereMat.map.dispose();
      sphereMat.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Load room panorama texture whenever activeRoom changes
  useEffect(() => {
    if (!activeRoom || webglFallback) return;
    const engine = sceneRef.current;
    if (!engine) return;

    let cancelled = false;
    setIsLoadingRoom(true);

    const img = new Image();
    if (!activeRoom.panoramaUrl.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
    }
    img.onload = () => {
      if (cancelled || !sceneRef.current) return;
      const panoCanvas = buildSeamlessPanoramaCanvas(img);
      const texture = new THREE.CanvasTexture(panoCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = engine.renderer.capabilities.getMaxAnisotropy();
      texture.needsUpdate = true;

      if (engine.sphereMat.map) {
        engine.sphereMat.map.dispose();
      }
      engine.sphereMat.map = texture;
      engine.sphereMat.needsUpdate = true;

      // Orient camera smoothly to room initial yaw
      const yawRad = THREE.MathUtils.degToRad(activeRoom.initialYawDeg || 0);
      engine.camera.position.set(Math.sin(yawRad) * -0.1, 0, Math.cos(yawRad) * -0.1);
      engine.controls.update();
      setIsLoadingRoom(false);
      engine.requestRender();
    };
    img.onerror = () => {
      if (cancelled) return;
      setIsLoadingRoom(false);
    };
    img.src = activeRoom.panoramaUrl;

    return () => {
      cancelled = true;
    };
  }, [activeRoom, webglFallback]);

  const handleResetView = () => {
    setFov(72);
    if (sceneRef.current && activeRoom) {
      const yawRad = THREE.MathUtils.degToRad(activeRoom.initialYawDeg || 0);
      sceneRef.current.camera.position.set(Math.sin(yawRad) * -0.1, 0, Math.cos(yawRad) * -0.1);
      sceneRef.current.controls.update();
      sceneRef.current.requestRender();
    }
    setFallbackOffsetX(0);
  };

  if (!activeRoom) {
    return (
      <div className="p-8 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl text-center">
        <p className="text-sm text-[#666159]">Belum ada ruangan tur virtual untuk unit ini.</p>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-[#1C1B18] select-none ${
        isFullscreenModal
          ? 'w-full h-full rounded-none'
          : 'w-full h-[520px] md:h-[600px] rounded-2xl border border-[#E3DDD3]'
      }`}
    >
      {/* Isolated WebGL mount container */}
      {!webglFallback ? (
        <div
          ref={canvasMountRef}
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
          aria-label={`Tur virtual 360 derajat ${unit.name} - ${activeRoom.roomName}`}
        />
      ) : (
        <div
          className="absolute inset-0 w-full h-full overflow-hidden cursor-ew-resize"
          onMouseMove={(e) => {
            if (e.buttons === 1) {
              setFallbackOffsetX((prev) => Math.max(-40, Math.min(40, prev + e.movementX * 0.15)));
            }
          }}
        >
          <img
            src={activeRoom.panoramaUrl}
            alt={activeRoom.roomName}
            referrerPolicy="no-referrer"
            style={{ transform: `translateX(${fallbackOffsetX}%) scale(1.35)` }}
            className="w-full h-full object-cover transition-transform duration-150"
          />
        </div>
      )}

      {/* Projected 3D Hotspot Markers */}
      {!webglFallback &&
        projectedHotspots.map(
          ({ hotspot, x, y, visible }) =>
            visible && (
              <button
                key={hotspot.id}
                type="button"
                onClick={() => setActiveRoomId(hotspot.targetRoomId)}
                style={{ transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)` }}
                className="absolute top-0 left-0 z-10 flex items-center gap-2 px-3 py-1.5 bg-[#FAF8F4]/95 text-[#1C1B18] border border-[#9A6B3F] rounded-lg shadow-lg hover:bg-[#9A6B3F] hover:text-white transition-colors text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>{hotspot.label}</span>
              </button>
            ),
        )}

      {/* Subtle Loading Overlay */}
      {isLoadingRoom && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#1C1B18]/75 text-[#FAF8F4]">
          <div className="text-center">
            <p className="text-xs font-mono tracking-wide text-[#D6C2A8] mb-1">
              Memuat Panorama 360°
            </p>
            <p className="font-display text-xl">{activeRoom.roomName}</p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Context Header */}
      <div className="absolute top-4 left-4 right-4 z-20 flex items-start justify-between gap-4 pointer-events-none">
        <div className="bg-[#1C1B18]/85 text-[#FAF8F4] px-4 py-2.5 rounded-xl border border-white/10 pointer-events-auto max-w-md">
          <p className="text-[11px] font-mono text-[#D6C2A8] truncate">
            {unit.cluster} · {unit.typeLabel} · Geser layar untuk melihat 360°
          </p>
          <p className="font-display text-lg md:text-xl font-semibold leading-tight">
            {unit.name} — {activeRoom.roomName}
          </p>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          {onRequestSchedule && (
            <button
              type="button"
              onClick={() => onRequestSchedule(unit.name)}
              className="hidden sm:inline-flex items-center px-3.5 py-2 text-xs font-semibold bg-[#9A6B3F] text-white rounded-lg hover:bg-[#7D5530] transition-colors whitespace-nowrap cursor-pointer"
            >
              Jadwalkan Survei Unit
            </button>
          )}
          {onToggleFullscreen && !isFullscreenModal && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label="Buka tur layar penuh"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#1C1B18]/85 text-[#FAF8F4] border border-white/15 rounded-lg hover:bg-[#1C1B18] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Expand className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Layar Penuh</span>
            </button>
          )}
          {isFullscreenModal && onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              aria-label="Tutup tur layar penuh"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#FAF8F4] text-[#1C1B18] rounded-lg hover:bg-[#EFECE6] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Tutup Tur</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Mini Floorplan Overlay (Only when toggled) */}
      {showFloorplan && (
        <div className="absolute bottom-28 right-4 z-20 w-64 bg-[#FAF8F4]/95 text-[#1C1B18] border border-[#E3DDD3] rounded-xl p-3.5 shadow-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold">Denah Orientasi Ruangan</span>
            <span className="text-[11px] font-mono text-[#666159]">{rooms.length} Ruang</span>
          </div>
          <svg viewBox="0 0 220 130" className="w-full h-28 bg-[#F2EFE9] rounded-lg border border-[#E3DDD3]">
            <rect x="14" y="14" width="90" height="52" rx="4" fill="#FAF8F4" stroke="#C9BFA9" />
            <rect x="112" y="14" width="94" height="52" rx="4" fill="#FAF8F4" stroke="#C9BFA9" />
            <rect x="14" y="72" width="110" height="44" rx="4" fill="#FAF8F4" stroke="#C9BFA9" />
            <rect x="130" y="72" width="76" height="44" rx="4" fill="#E9EFE7" stroke="#A6BEA2" />
            {rooms.slice(0, 4).map((room, idx) => {
              const coords = [
                { cx: 59, cy: 40 },
                { cx: 159, cy: 40 },
                { cx: 69, cy: 94 },
                { cx: 168, cy: 94 },
              ][idx];
              const isActive = room.roomId === activeRoom.roomId;
              return (
                <g
                  key={room.roomId}
                  onClick={() => setActiveRoomId(room.roomId)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={coords.cx}
                    cy={coords.cy}
                    r={isActive ? 9 : 6}
                    fill={isActive ? '#9A6B3F' : '#1C1B18'}
                  />
                  <text
                    x={coords.cx}
                    y={coords.cy + 19}
                    textAnchor="middle"
                    fontSize="8"
                    fill="#1C1B18"
                    fontWeight={isActive ? '700' : '500'}
                  >
                    {room.roomName.split(' ').slice(0, 2).join(' ')}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(940px,94%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setHudCollapsed((prev) => !prev)}
          className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C1B18]/90 text-[#FAF8F4] text-[11px] font-medium rounded-t-lg border border-b-0 border-white/15 hover:bg-[#1C1B18] cursor-pointer"
        >
          {hudCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Tampilkan Kontrol Tur</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Sembunyikan Kontrol</span>
            </>
          )}
        </button>

        {!hudCollapsed && (
          <div className="w-full bg-[#1C1B18]/92 text-[#FAF8F4] border border-white/15 rounded-xl px-3.5 py-2.5 shadow-2xl flex flex-wrap items-center justify-between gap-3">
            {/* Room Switcher Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
              {rooms.map((room, index) => {
                const isActive = room.roomId === activeRoom.roomId;
                return (
                  <button
                    key={room.roomId}
                    type="button"
                    onClick={() => setActiveRoomId(room.roomId)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#9A6B3F] text-white'
                        : 'bg-white/10 text-[#E5DFD5] hover:bg-white/20'
                    }`}
                  >
                    0{index + 1}. {room.roomName}
                  </button>
                );
              })}
            </div>

            {/* Camera Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setAutoRotate((prev) => !prev)}
                title={autoRotate ? 'Jeda putar otomatis' : 'Putar otomatis'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs whitespace-nowrap cursor-pointer"
              >
                {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span className="hidden md:inline">{autoRotate ? 'Jeda' : 'Putar'}</span>
              </button>
              <button
                type="button"
                onClick={() => setFov((prev) => Math.max(42, prev - 8))}
                aria-label="Perbesar pandangan"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setFov((prev) => Math.min(92, prev + 8))}
                aria-label="Perkecil pandangan"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Atur ulang sudut pandang"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowFloorplan((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap cursor-pointer ${
                  showFloorplan ? 'bg-[#9A6B3F] text-white' : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Denah</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
