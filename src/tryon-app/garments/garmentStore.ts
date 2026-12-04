import { create } from 'zustand';
import { GarmentItem, GarmentCategory, FetchImageResponse } from '../../shared/types';
import { APP_CONFIG } from '../../shared/constants';
import { classifyMultiModal, classifyImageVisually, extractTokensFromUrl } from './classifier';
import { removeBackgroundClient } from './bgRemoval';
import { visionManager } from '../vision/visionManager';

export interface IngestOptions {
  imageUrl: string;
  category?: GarmentCategory;
  confidence?: number;
  title?: string;
  brand?: string;
  price?: string;
  categoryHint?: string;
}

interface GarmentStoreState {
  items: GarmentItem[];
  activeItemId: string | null;
  isLoading: boolean;
  loadingMessage: string | null;

  // Actions
  ingestItemFromUrl: (opts: IngestOptions) => Promise<string | null>;
  ingestItemFromFile: (file: File) => Promise<string | null>;
  removeItem: (id: string) => void;
  clearOutfit: () => void;
  toggleVisibility: (id: string) => void;
  setActiveItem: (id: string | null) => void;
  updateItemTransform: (id: string, updates: Partial<Pick<GarmentItem, 'scale' | 'offsetX' | 'offsetY' | 'rotation'>>) => void;
  updateCategory: (id: string, category: GarmentCategory) => void;
  updateProcessedImage: (id: string, newProcessedUrl: string) => void;
}

function loadImageToCanvas(dataUrl: string): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => resolve(null), 2000);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      try {
        let w = img.naturalWidth || img.width || 400;
        let h = img.naturalHeight || img.height || 400;
        const maxDim = 900;
        if (w > maxDim || h > maxDim) {
          const s = maxDim / Math.max(w, h);
          w = Math.max(1, Math.round(w * s));
          h = Math.max(1, Math.round(h * s));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas);
          return;
        }
      } catch {
        // fallback
      }
      resolve(null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = dataUrl;
  });
}

function getImageNaturalDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve({ width: 1, height: 1 });
      return;
    }
    // Safety timeout for jsdom / test environments where Image doesn't load external URLs
    const timer = setTimeout(() => {
      resolve({ width: 1, height: 1 });
    }, 400);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      resolve({
        width: img.naturalWidth || img.width || 1,
        height: img.naturalHeight || img.height || 1,
      });
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve({ width: 1, height: 1 });
    };
    img.src = dataUrl;
  });
}

export const useGarmentStore = create<GarmentStoreState>((set, get) => ({
  items: [],
  activeItemId: null,
  isLoading: false,
  loadingMessage: null,

  ingestItemFromUrl: async (opts: IngestOptions) => {
    const { items } = get();
    if (items.length >= APP_CONFIG.maxOutfitItems) {
      alert(`Outfit limit reached (${APP_CONFIG.maxOutfitItems} items max). Please remove an item first.`);
      return null;
    }

    set({ isLoading: true, loadingMessage: 'Downloading product image...' });

    try {
      let dataUrl = opts.imageUrl;

      // In browser extension environment, request background service worker to fetch image to avoid CORS taint
      if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.runtime?.sendMessage) {
        try {
          const res = (await chrome.runtime.sendMessage({
            type: 'FETCH_IMAGE',
            url: opts.imageUrl,
          })) as FetchImageResponse;

          if (res?.success && res.dataUrl) {
            dataUrl = res.dataUrl;
          }
        } catch {
          // Normal direct fetch fallback when service worker is idle
          dataUrl = opts.imageUrl;
        }
      }

      set({ loadingMessage: 'Analyzing garment & category detection...' });

      // Multi-modal category classification
      let predictedCategory = opts.category;
      let confidence = opts.confidence ?? 0.9;
      let precomputedLandmarks: Array<{ x: number; y: number; z: number }> | null = null;

      if (!predictedCategory) {
        const textHints = `${opts.brand || ''} ${opts.title || ''} ${opts.categoryHint || ''}`.trim();
        let canvas = await loadImageToCanvas(dataUrl);

        // If external http image failed CORS on web outside extension, try backend proxy
        if (!canvas && dataUrl.startsWith('http')) {
          try {
            const proxyUrl = `http://localhost:3001/api/v1/catalog/proxy-image?url=${encodeURIComponent(dataUrl)}`;
            const proxyCanvas = await loadImageToCanvas(proxyUrl);
            if (proxyCanvas) {
              dataUrl = proxyUrl;
              canvas = proxyCanvas;
            }
          } catch {
            // proxy unavailable
          }
        }

        if (canvas) {
          // Run static face detection once if image isn't flat-lay wide eyewear
          try {
            precomputedLandmarks = await visionManager.detectFaceOnStaticImage(canvas);
          } catch {
            // face detection skipped
          }

          const hasModelFace = Boolean(precomputedLandmarks && precomputedLandmarks.length >= 468);

          // Zero-shot visual silhouette & foreground bounding box classifier
          const classification = classifyImageVisually(canvas, textHints, opts.imageUrl, hasModelFace);
          predictedCategory = classification.category;
          confidence = classification.confidence;

          // Only verify dark sunglasses lenses on a model portrait if text hints didn't already classify clothing
          if (hasModelFace && precomputedLandmarks && classification.source !== 'multimodal') {
            try {
              const leftEye = precomputedLandmarks[33];
              const rightEye = precomputedLandmarks[263];
              const cheek = precomputedLandmarks[205] || precomputedLandmarks[50];
              const eyeSpan = Math.hypot((rightEye.x - leftEye.x) * canvas.width, (rightEye.y - leftEye.y) * canvas.height);

              if (eyeSpan > 15 && cheek) {
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  const sampleBoxBrightness = (nx: number, ny: number, size: number) => {
                    const bx = Math.max(0, Math.min(canvas!.width - 2, Math.round(nx * canvas!.width - size / 2)));
                    const by = Math.max(0, Math.min(canvas!.height - 2, Math.round(ny * canvas!.height - size / 2)));
                    const bw = Math.max(2, Math.min(canvas!.width - bx, Math.round(size)));
                    const bh = Math.max(2, Math.min(canvas!.height - by, Math.round(size)));
                    const d = ctx.getImageData(bx, by, bw, bh).data;
                    let total = 0;
                    for (let i = 0; i < d.length; i += 4) {
                      total += (d[i] + d[i + 1] + d[i + 2]) / 3;
                    }
                    return total / Math.max(1, d.length / 4);
                  };

                  const leftEyeB = sampleBoxBrightness(leftEye.x, leftEye.y, eyeSpan * 0.25);
                  const rightEyeB = sampleBoxBrightness(rightEye.x, rightEye.y, eyeSpan * 0.25);
                  const cheekB = sampleBoxBrightness(cheek.x, cheek.y, eyeSpan * 0.25);
                  const avgEyeB = (leftEyeB + rightEyeB) / 2;

                  if (avgEyeB < 95 && cheekB - avgEyeB > 50) {
                    predictedCategory = 'sunglasses/eyeglasses';
                    confidence = 0.96;
                  }
                }
              }
            } catch {
              // eye brightness analysis skipped
            }
          }
        } else {
          // Fallback when canvas context is unavailable
          const dims = await getImageNaturalDimensions(dataUrl);
          const aspectRatio = dims.width / Math.max(1, dims.height);
          const classification = classifyMultiModal({
            textHints,
            url: opts.imageUrl,
            aspectRatio,
          });
          predictedCategory = classification.category;
          confidence = classification.confidence;
        }
      }

      set({
        loadingMessage: `Detected ${predictedCategory} (${Math.round(confidence * 100)}%). Removing background...`,
      });

      // Run on-device background removal & model-wearer isolation
      let processedImageUrl = dataUrl;
      try {
        processedImageUrl = await removeBackgroundClient(dataUrl, predictedCategory, precomputedLandmarks);
      } catch (bgErr) {
        console.warn('[Stylera GarmentStore] Background removal skipped:', bgErr);
      }

      // Generate clean title if not provided
      let itemTitle = opts.title;
      if (!itemTitle || itemTitle === 'Fashion Item' || itemTitle === 'Product Item') {
        const urlTokens = extractTokensFromUrl(opts.imageUrl);
        if (urlTokens && urlTokens.trim().length > 3) {
          itemTitle = urlTokens
            .split(/\s+/)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .slice(0, 5)
            .join(' ');
        } else {
          itemTitle = predictedCategory.charAt(0).toUpperCase() + predictedCategory.slice(1);
        }
      }

      const newItem: GarmentItem = {
        id: `garment-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        sourceUrl: opts.imageUrl,
        processedImageUrl,
        category: predictedCategory,
        confidence,
        title: itemTitle,
        brand: opts.brand,
        price: opts.price,
        visible: true,
        scale: 1.0,
        offsetX: 0,
        offsetY: 0,
        rotation: 0,
        addedAt: Date.now(),
      };

      set((state) => ({
        items: [...state.items, newItem],
        activeItemId: newItem.id,
        isLoading: false,
        loadingMessage: null,
      }));

      return newItem.id;
    } catch (err: any) {
      console.error('[Stylera GarmentStore] Failed to ingest garment:', err);
      set({ isLoading: false, loadingMessage: null });
      return null;
    }
  },

  ingestItemFromFile: async (file: File) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = reader.result as string;
        const rawName = file.name.replace(/\.[^/.]+$/, '');
        const cleanTitle = rawName.replace(/[\-_+.]/g, ' ').trim();
        const id = await get().ingestItemFromUrl({
          imageUrl: dataUrl,
          title: cleanTitle,
          categoryHint: cleanTitle,
        });
        resolve(id);
      };
      reader.readAsDataURL(file);
    });
  },

  removeItem: (id: string) => {
    set((state) => ({
      items: state.items.filter((item) => item.id !== id),
      activeItemId: state.activeItemId === id ? null : state.activeItemId,
    }));
  },

  clearOutfit: () => {
    set({ items: [], activeItemId: null });
  },

  toggleVisibility: (id: string) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, visible: !item.visible } : item
      ),
    }));
  },

  setActiveItem: (id: string | null) => {
    set({ activeItemId: id });
  },

  updateItemTransform: (id, updates) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, ...updates } : item
      ),
    }));
  },

  updateCategory: (id: string, category: GarmentCategory) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, category } : item
      ),
    }));
  },

  updateProcessedImage: (id: string, newProcessedUrl: string) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, processedImageUrl: newProcessedUrl } : item
      ),
    }));
  },
}));
