import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useCameraStore } from './cameraStore';
import { useGarmentStore } from '../garments/garmentStore';
import { visionManager } from '../vision/visionManager';
import { OverlayRenderer } from '../render/overlayRenderer';
import { CATEGORY_ANCHORS } from '../garments/categoryAnchors';
import { FlipHorizontal, Settings2, Activity, Camera, Crosshair, Sparkles, Cpu } from 'lucide-react';
import { SnapshotPreviewModal } from '../ui/SnapshotPreviewModal';
import { decartVtonClient } from '../vision/decartVtonClient';

interface CameraViewportProps {
  children?: React.ReactNode;
}

export const CameraViewport: React.FC<CameraViewportProps> = ({ children }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<OverlayRenderer | null>(null);
  const animationFrameId = useRef<number | null>(null);

  const {
    stream,
    isMirrored,
    toggleMirror,
    isAutoFraming,
    toggleAutoFraming,
    tryonEngine,
    setTryonEngine,
    toggleTryonEngine,
    setVideoElement,
    resolution,
    availableDevices,
    selectedDeviceId,
    setSelectedDevice,
  } = useCameraStore();

  const { items } = useGarmentStore();

  const [showSettings, setShowSettings] = useState(false);
  const [modelStatus, setModelStatus] = useState<string>('Initializing AI...');
  const [isTracking, setIsTracking] = useState(false);
  const isTrackingRef = useRef(false);
  const [currentFps, setCurrentFps] = useState<number>(30);
  const [perfTier, setPerfTier] = useState<'low' | 'balanced' | 'high'>('balanced');
  const [snapshotResult, setSnapshotResult] = useState<{ snapshot: string; rawVideo: string } | null>(null);
  const frameCountRef = useRef(0);
  const lastFpsUpdateRef = useRef(performance.now());
  const lastFaceDetectionTimeRef = useRef(performance.now());

  // Auto-framing smooth state
  const targetViewportRef = useRef({ scale: 1, translateX: 0, translateY: 0 });
  const currentViewportRef = useRef({ scale: 1, translateX: 0, translateY: 0 });
  const [viewportTransform, setViewportTransform] = useState({ scale: 1, translateX: 0, translateY: 0 });
  const [neuralVtonStatus, setNeuralVtonStatus] = useState<string>('');

  // Keep reactive state synced to refs so requestVideoFrameCallback/RAF loop never holds stale closures
  const itemsRef = useRef(items);
  const isMirroredRef = useRef(isMirrored);
  const isAutoFramingRef = useRef(isAutoFraming);
  const videoFrameCbIdRef = useRef<number | null>(null);
  const isLoopRunningRef = useRef(false);

  itemsRef.current = items;
  isMirroredRef.current = isMirrored;
  isAutoFramingRef.current = isAutoFraming;

  useEffect(() => {
    decartVtonClient.onStatusChange((status) => {
      if (status === 'connecting') setNeuralVtonStatus('Connecting Lucy V-TON...');
      else if (status === 'connected') setNeuralVtonStatus('Neural Live Streaming');
      else setNeuralVtonStatus('');
    });
  }, []);

  useEffect(() => {
    if (tryonEngine === 'neural-vton' && stream) {
      const activeGarment = items[0]
        ? {
            id: items[0].id,
            title: items[0].title || 'Product',
            category: items[0].category,
            imageUrl: items[0].processedImageUrl || items[0].sourceUrl,
            brand: items[0].brand,
          }
        : undefined;

      decartVtonClient.connect(stream, activeGarment).catch(console.error);
    } else if (tryonEngine === 'on-device') {
      decartVtonClient.disconnect();
    }
  }, [tryonEngine, stream]);

  useEffect(() => {
    if (tryonEngine === 'neural-vton' && items[0]) {
      decartVtonClient.setGarment({
        id: items[0].id,
        title: items[0].title || 'Product',
        category: items[0].category,
        imageUrl: items[0].processedImageUrl || items[0].sourceUrl,
        brand: items[0].brand,
      });
    }
  }, [items, tryonEngine]);

  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!video || !renderer) return;

    try {
      const w = video.videoWidth || 1280;
      const h = video.videoHeight || 720;

      // 1. Capture raw video
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = w;
      rawCanvas.height = h;
      const rawCtx = rawCanvas.getContext('2d');
      if (rawCtx) {
        if (isMirrored) {
          rawCtx.translate(w, 0);
          rawCtx.scale(-1, 1);
        }
        rawCtx.drawImage(video, 0, 0, w, h);
      }
      const rawVideoDataUrl = rawCanvas.toDataURL('image/png');

      // 2. Capture composite (video + Three.js overlay with auto-framing crop)
      const compCanvas = document.createElement('canvas');
      compCanvas.width = w;
      compCanvas.height = h;
      const compCtx = compCanvas.getContext('2d');
      if (compCtx) {
        if (isMirrored) {
          compCtx.translate(w, 0);
          compCtx.scale(-1, 1);
        }
        compCtx.drawImage(video, 0, 0, w, h);
        compCtx.drawImage(renderer.getCanvas(), 0, 0, w, h);
      }

      // If auto-framing was active, apply the same framed crop to snapshot
      if (isAutoFraming && currentViewportRef.current.scale > 1.02) {
        const framedCanvas = document.createElement('canvas');
        framedCanvas.width = w;
        framedCanvas.height = h;
        const fCtx = framedCanvas.getContext('2d');
        if (fCtx) {
          const s = currentViewportRef.current.scale;
          const tx = (currentViewportRef.current.translateX / 100) * w;
          const ty = (currentViewportRef.current.translateY / 100) * h;
          fCtx.translate(w / 2, h / 2);
          fCtx.scale(s, s);
          fCtx.translate(tx, ty);
          fCtx.translate(-w / 2, -h / 2);
          fCtx.drawImage(compCanvas, 0, 0);
          setSnapshotResult({ snapshot: framedCanvas.toDataURL('image/png'), rawVideo: rawVideoDataUrl });
          return;
        }
      }

      const snapshotDataUrl = compCanvas.toDataURL('image/png');
      setSnapshotResult({ snapshot: snapshotDataUrl, rawVideo: rawVideoDataUrl });
    } catch (err) {
      console.warn('Snapshot error:', err);
    }
  };

  // Initialize MediaPipe Vision models
  useEffect(() => {
    let isMounted = true;
    visionManager
      .initialize()
      .then((ok) => {
        if (isMounted) {
          setModelStatus(ok ? 'Ready' : 'Vision Offline (2D Preview Mode)');
        }
      })
      .catch(() => {
        if (isMounted) {
          setModelStatus('Vision Offline');
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Initialize OverlayRenderer
  useEffect(() => {
    if (canvasRef.current && !rendererRef.current) {
      rendererRef.current = new OverlayRenderer(canvasRef.current);
    }
    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Video Frame Loop callback (reads reactive values from refs to prevent stale closure bugs)
  const runFrameLoop = useCallback(() => {
    const video = videoRef.current;
    const renderer = rendererRef.current;

    if (!video || video.paused || video.ended || !renderer) {
      animationFrameId.current = requestAnimationFrame(runFrameLoop);
      return;
    }

    const activeItems = itemsRef.current;
    const mirrored = isMirroredRef.current;
    const autoFraming = isAutoFramingRef.current;
    const now = performance.now();

    // Calculate FPS
    frameCountRef.current++;
    if (now - lastFpsUpdateRef.current >= 1000) {
      setCurrentFps(Math.round((frameCountRef.current * 1000) / (now - lastFpsUpdateRef.current)));
      frameCountRef.current = 0;
      lastFpsUpdateRef.current = now;
    }

    // Sync canvas resolution with video dimensions
    if (video.videoWidth && video.videoHeight) {
      const canvas = renderer.getCanvas();
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        renderer.resize(video.videoWidth, video.videoHeight);
      }
    }

    // Determine which detectors are needed based on active items to maximize FPS (30 FPS target)
    const needFace =
      activeItems.length === 0 ||
      activeItems.some((i) => {
        const b = CATEGORY_ANCHORS[i.category]?.bodyType;
        return b === 'face' || b === 'head' || b === 'neck' || i.category === 'earrings';
      });
    const needPose =
      activeItems.length === 0 ||
      activeItems.some((i) => {
        const b = CATEGORY_ANCHORS[i.category]?.bodyType;
        return (
          b === 'upper_body' ||
          b === 'lower_body' ||
          b === 'dress' ||
          b === 'footwear' ||
          b === 'wrist' ||
          b === 'ring'
        );
      });

    // Run MediaPipe detection
    const detection = visionManager.detect(video, now, { needFace, needPose });

    const hasFace = Boolean(detection.faceResult?.faceLandmarks && detection.faceResult.faceLandmarks.length > 0);
    const hasPose = Boolean(detection.poseResult?.landmarks && detection.poseResult.landmarks.length > 0);
    const hasActiveTracking = hasFace || hasPose;

    if (hasActiveTracking !== isTrackingRef.current) {
      isTrackingRef.current = hasActiveTracking;
      setIsTracking(hasActiveTracking);
    }

    // Auto-Framing / Face Center Tracking calculation
    if (hasFace && detection.faceResult?.faceLandmarks?.[0]) {
      lastFaceDetectionTimeRef.current = now;
      const face = detection.faceResult.faceLandmarks[0];
      const nose = face[168] || face[1] || face[4];
      const forehead = face[10];
      const chin = face[152];
      const leftCheek = face[234];
      const rightCheek = face[454];

      if (nose && forehead && chin) {
        const faceCenterX = nose.x;
        const faceCenterY = (forehead.y + chin.y) / 2;
        const faceSpanX = Math.abs((rightCheek?.x ?? faceCenterX) - (leftCheek?.x ?? faceCenterX));
        const faceSpanY = Math.abs(chin.y - forehead.y);
        const faceSize = Math.max(faceSpanX, faceSpanY, 0.12);

        // Optimal zoom: scale up when user is far away to focus on face & wearables
        const targetZoom = Math.max(1.05, Math.min(1.48, 0.32 / faceSize));

        // Pan to keep face centered horizontally and with pleasing 12% headroom
        const maxPan = ((targetZoom - 1) / targetZoom) * 40;
        const rawPanX = (faceCenterX - 0.5) * 100 * (mirrored ? 1 : -1);
        const rawPanY = (0.42 - faceCenterY) * 100;

        const panX = Math.max(-maxPan, Math.min(maxPan, rawPanX));
        const panY = Math.max(-maxPan, Math.min(maxPan, rawPanY));

        targetViewportRef.current = {
          scale: targetZoom,
          translateX: panX,
          translateY: panY,
        };
      }
    } else if (hasPose && detection.poseResult?.landmarks?.[0]) {
      const pose = detection.poseResult.landmarks[0];
      const nose = pose[0];
      if (nose) {
        const panX = (nose.x - 0.5) * 100 * (mirrored ? 1 : -1);
        const panY = (0.42 - nose.y) * 100;
        targetViewportRef.current = {
          scale: 1.15,
          translateX: Math.max(-18, Math.min(18, panX)),
          translateY: Math.max(-18, Math.min(18, panY)),
        };
      }
    } else if (now - lastFaceDetectionTimeRef.current > 1200) {
      // Graceful return to normal 1x wide view
      targetViewportRef.current = { scale: 1, translateX: 0, translateY: 0 };
    }

    // Smooth cinema-like viewport lerp
    const cur = currentViewportRef.current;
    const tgt = autoFraming ? targetViewportRef.current : { scale: 1, translateX: 0, translateY: 0 };
    const LERP = 0.08;
    cur.scale += (tgt.scale - cur.scale) * LERP;
    cur.translateX += (tgt.translateX - cur.translateX) * LERP;
    cur.translateY += (tgt.translateY - cur.translateY) * LERP;

    setViewportTransform({
      scale: Number(cur.scale.toFixed(3)),
      translateX: Number(cur.translateX.toFixed(2)),
      translateY: Number(cur.translateY.toFixed(2)),
    });

    // Render overlay scene
    renderer.render(detection, activeItems, mirrored, video);

    // Schedule next frame
    if ('requestVideoFrameCallback' in HTMLVideoElement.prototype && (video as any).requestVideoFrameCallback) {
      videoFrameCbIdRef.current = (video as any).requestVideoFrameCallback(runFrameLoop);
    } else {
      animationFrameId.current = requestAnimationFrame(runFrameLoop);
    }
  }, []);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      setVideoElement(videoRef.current);
    }
  }, [stream, setVideoElement]);

  const handleVideoLoadedMetadata = () => {
    if (videoRef.current) {
      videoRef.current
        .play()
        .then(() => {
          if (!isLoopRunningRef.current) {
            isLoopRunningRef.current = true;
            runFrameLoop();
          }
        })
        .catch(console.error);
    }
  };

  useEffect(() => {
    return () => {
      isLoopRunningRef.current = false;
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
      if (videoFrameCbIdRef.current !== null && videoRef.current && (videoRef.current as any).cancelVideoFrameCallback) {
        try {
          (videoRef.current as any).cancelVideoFrameCallback(videoFrameCbIdRef.current);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full bg-slate-950 overflow-hidden flex items-center justify-center select-none">
      {/* Dynamic Auto-Framing / Center Stage Viewport Container */}
      <div
        className="absolute inset-0 w-full h-full flex items-center justify-center pointer-events-none overflow-hidden"
        style={{
          transform: isAutoFraming
            ? `scale(${viewportTransform.scale}) translate(${viewportTransform.translateX}%, ${viewportTransform.translateY}%)`
            : 'none',
          transformOrigin: 'center center',
          transition: 'transform 0.12s cubic-bezier(0.2, 0.8, 0.2, 1)',
        }}
      >
        {/* Underlying Webcam Video */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          onLoadedMetadata={handleVideoLoadedMetadata}
          className={`absolute inset-0 w-full h-full object-cover pointer-events-auto transition-transform duration-150 ${
            isMirrored ? 'scale-x-[-1]' : 'scale-x-100'
          }`}
        />

        {/* Render Canvas (Three.js overlay stacked directly above video) */}
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-transform duration-150 ${
            isMirrored ? 'scale-x-[-1]' : 'scale-x-100'
          }`}
        />
      </div>

      {/* Additional Overlays / Children (drop zones, static preview, outfit tray) */}
      <div className="absolute inset-0 pointer-events-auto">{children}</div>

      {/* 3D Tracking Guidance / AI Virtual Fit Status Toast (unobtrusive upper-bottom dock position) */}
      {items.length > 0 && !isTracking && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 pointer-events-none transition-all duration-300">
          <div className="studio-glass-strong border-amber-400/30 text-amber-200 text-[10px] font-medium px-3 py-1 rounded-full shadow-xl flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
            <span>Face camera to align {items[items.length - 1]?.category.split('/')[0] || 'garment'}</span>
          </div>
        </div>
      )}

      {items.length > 0 && isTracking && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 pointer-events-none transition-all duration-300">
          <div className="studio-glass px-3 py-1 rounded-full shadow-xl flex items-center gap-1.5 border-pink-400/25">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            <span className="text-[10px] font-semibold bg-gradient-to-r from-pink-300 to-purple-300 bg-clip-text text-transparent">
              {tryonEngine === 'neural-vton' ? 'Neural V-TON:' : '3D Fit:'}
            </span>
            <span className="text-[10px] text-slate-200 truncate max-w-[220px]">
              {items[items.length - 1]?.category === 'sunglasses/eyeglasses'
                ? 'Frames aligned to eye contour'
                : items[items.length - 1]?.category === 'cap/hat/beanie'
                ? 'Snug above brow line'
                : items[items.length - 1]?.category?.includes('shirt') || items[items.length - 1]?.category === 't-shirt'
                ? 'Drape locked to shoulders'
                : items[items.length - 1]?.category === 'watch'
                ? 'Anchored cleanly to wrist'
                : 'Live real-time tracking'}
            </span>
          </div>
        </div>
      )}

      {/* Quick Controls Bar (Top Floating Studio HUD) */}
      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-auto z-20 gap-2">
        <div className="flex items-center gap-1.5 studio-glass px-2.5 py-1 rounded-xl shadow-lg">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
          <span className="text-[10px] font-bold tracking-wider text-white">LIVE</span>
          <span className="text-[10px] text-slate-400 border-l border-white/10 pl-1.5 hidden sm:inline">
            {resolution}
          </span>
          <span className="text-[10px] text-pink-300 border-l border-white/10 pl-1.5 font-mono flex items-center gap-1">
            <Activity className="w-2.5 h-2.5 text-pink-400" />
            {currentFps}
          </span>
        </div>

        <div className="flex items-center gap-1 studio-glass p-1 rounded-xl shadow-lg">
          {/* Dual-Engine Mode Switcher Button */}
          <button
            onClick={toggleTryonEngine}
            title={
              tryonEngine === 'neural-vton'
                ? 'Active: Decart Neural V-TON (Generative LiveKit). Click for 3D Mesh.'
                : 'Active: On-Device 3D Mesh (Instant, 0ms). Click for Neural V-TON.'
            }
            className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 transition-all ${
              tryonEngine === 'neural-vton'
                ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-sm ring-1 ring-white/25'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/10'
            }`}
          >
            {tryonEngine === 'neural-vton' ? (
              <>
                <Sparkles className="w-3 h-3 text-pink-200 animate-pulse" />
                <span>Neural V-TON</span>
              </>
            ) : (
              <>
                <Cpu className="w-3 h-3 text-cyan-300" />
                <span>3D Mesh</span>
              </>
            )}
          </button>

          {neuralVtonStatus && tryonEngine === 'neural-vton' ? (
            <span className="text-[9px] text-purple-300 font-medium px-1.5 hidden sm:flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
              {neuralVtonStatus}
            </span>
          ) : !isTracking && items.length === 0 ? (
            <span className="text-[9px] text-slate-400 px-1.5 font-medium hidden sm:inline">
              {modelStatus}
            </span>
          ) : null}

          <button
            onClick={toggleAutoFraming}
            title={isAutoFraming ? 'Disable Smart Auto-Framing' : 'Enable Smart Auto-Framing (Face Focus)'}
            className={`p-1.5 rounded-lg transition-colors ${
              isAutoFraming
                ? 'bg-pink-500/20 text-pink-300 border border-pink-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={toggleMirror}
            title={isMirrored ? 'Disable Mirror' : 'Enable Mirror'}
            className={`p-1.5 rounded-lg transition-colors ${
              isMirrored
                ? 'bg-pink-500/20 text-pink-300 border border-pink-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleTakeSnapshot}
            title="Take Snapshot"
            className="p-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white shadow-md shadow-pink-500/25 transition-all"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setShowSettings(!showSettings)}
            title="Camera Settings"
            className={`p-1.5 rounded-lg transition-colors ${
              showSettings
                ? 'bg-pink-500/20 text-pink-300 border border-pink-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Dropdown Camera Settings Flyout */}
      {showSettings && (
        <div className="absolute top-14 right-2.5 w-60 studio-glass-strong rounded-2xl p-3.5 shadow-2xl z-30 text-xs space-y-3 pointer-events-auto">
          <div>
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Camera Device
            </label>
            <select
              value={selectedDeviceId}
              onChange={(e) => setSelectedDevice(e.target.value)}
              className="w-full bg-black/50 border border-white/10 rounded-xl p-1.5 text-slate-200 text-xs focus:outline-none focus:border-pink-500"
            >
              {availableDevices.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Smart Auto-Framing
            </label>
            <button
              onClick={toggleAutoFraming}
              className={`w-full py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center justify-center gap-2 ${
                isAutoFraming
                  ? 'bg-pink-500/20 border-pink-500/40 text-pink-200'
                  : 'bg-black/40 border-white/10 text-slate-400'
              }`}
            >
              <Crosshair className="w-3 h-3" />
              <span>{isAutoFraming ? 'Center Stage On' : 'Full Frame'}</span>
            </button>
          </div>

          <div>
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Virtual Try-On Engine
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setTryonEngine('on-device')}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-all ${
                  tryonEngine === 'on-device'
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                    : 'bg-black/40 border-white/10 text-slate-400'
                }`}
              >
                <Cpu className="w-3 h-3" />
                <span>3D Mesh</span>
              </button>
              <button
                onClick={() => setTryonEngine('neural-vton')}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-medium flex items-center justify-center gap-1.5 border transition-all ${
                  tryonEngine === 'neural-vton'
                    ? 'bg-purple-500/20 border-purple-500/50 text-purple-200 shadow-sm'
                    : 'bg-black/40 border-white/10 text-slate-400'
                }`}
              >
                <Sparkles className="w-3 h-3 text-pink-400" />
                <span>Neural V-TON</span>
              </button>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Performance Mode
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(['low', 'balanced', 'high'] as const).map((tier) => (
                <button
                  key={tier}
                  onClick={() => setPerfTier(tier)}
                  className={`py-1 text-[11px] rounded-lg font-medium capitalize transition-all ${
                    perfTier === tier
                      ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white shadow-sm'
                      : 'bg-black/40 text-slate-400 hover:text-slate-200 border border-white/10'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Snapshot Preview Modal */}
      {snapshotResult && (
        <SnapshotPreviewModal
          snapshotDataUrl={snapshotResult.snapshot}
          rawVideoDataUrl={snapshotResult.rawVideo}
          onClose={() => setSnapshotResult(null)}
        />
      )}
    </div>
  );
};
