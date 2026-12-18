import React, { useState, useEffect, useCallback, useRef } from 'react';
import { UploadCloud, Plus, ImagePlus } from 'lucide-react';
import { useGarmentStore } from '../garments/garmentStore';

interface DropZoneProps {
  children?: React.ReactNode;
}

interface DragMetadata {
  title?: string;
  brand?: string;
  price?: string;
  categoryHint?: string;
  imageUrl?: string;
  category?: string;
  timestamp: number;
}

export const DropZone: React.FC<DropZoneProps> = ({ children }) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const { ingestItemFromUrl, ingestItemFromFile, items, isLoading, loadingMessage } = useGarmentStore();
  const pendingDragMetadataRef = useRef<DragMetadata | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await ingestItemFromFile(file);
    }
    e.target.value = '';
  };

  // Listen for drag metadata broadcasted from content script
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'STYLERIA_DRAG_METADATA' && event.data.metadata) {
        pendingDragMetadataRef.current = {
          ...event.data.metadata,
          timestamp: Date.now(),
        };
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);

      // 1. Check if local files were dropped
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        if (file.type.startsWith('image/')) {
          await ingestItemFromFile(file);
          return;
        }
      }

      // 2. Check if a custom JSON payload was transferred via dataTransfer
      let extractedTitle = '';
      let extractedBrand = '';
      let extractedCategoryHint = '';
      let extractedPrice = '';

      const customData = e.dataTransfer.getData('application/json');
      if (customData) {
        try {
          const parsed = JSON.parse(customData);
          if (parsed.imageUrl) {
            await ingestItemFromUrl(parsed);
            return;
          }
        } catch {
          // continue to next extraction
        }
      }

      // 3. Extract URL
      let url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');

      // 4. Extract HTML payload for img tags, alt texts, titles, links
      const html = e.dataTransfer.getData('text/html');
      if (html) {
        try {
          const parser = new DOMParser();
          const doc = parser.parseFromString(html, 'text/html');
          const img = doc.querySelector('img');
          const anchor = doc.querySelector('a');

          if (!url && img) {
            url = img.src || img.getAttribute('data-src') || '';
          }
          if (img) {
            extractedTitle = img.getAttribute('alt') || img.getAttribute('title') || '';
          }
          if (!extractedTitle && anchor) {
            extractedTitle = anchor.textContent?.trim() || anchor.getAttribute('title') || '';
          }
          if (!extractedTitle && doc.body) {
            extractedTitle = doc.body.textContent?.trim().slice(0, 100) || '';
          }
        } catch {
          // continue with regex fallback
          if (!url) {
            const match = html.match(/src=["'](.*?)["']/);
            if (match && match[1]) {
              url = match[1];
            }
          }
        }
      }

      // 5. Cross-reference with pendingDragMetadataRef from content script
      const pending = pendingDragMetadataRef.current;
      if (pending && Date.now() - pending.timestamp < 30000) {
        if (!url || url === pending.imageUrl || (pending.imageUrl && url.includes(pending.imageUrl.slice(-20)))) {
          url = url || pending.imageUrl || '';
          extractedTitle = extractedTitle || pending.title || '';
          extractedBrand = extractedBrand || pending.brand || '';
          extractedCategoryHint = extractedCategoryHint || pending.categoryHint || '';
          extractedPrice = extractedPrice || pending.price || '';
        } else if (!extractedTitle) {
          extractedTitle = pending.title || '';
          extractedBrand = pending.brand || '';
          extractedCategoryHint = pending.categoryHint || '';
        }
      }

      if (url && (url.startsWith('http') || url.startsWith('data:image/'))) {
        await ingestItemFromUrl({
          imageUrl: url,
          title: extractedTitle || undefined,
          brand: extractedBrand || undefined,
          categoryHint: extractedCategoryHint || undefined,
          price: extractedPrice || undefined,
        });
      }
    },
    [ingestItemFromFile, ingestItemFromUrl]
  );

  // Support clipboard paste (Ctrl+V of copied image or URL)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      // Check for image blob
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            await ingestItemFromFile(file);
            return;
          }
        }
      }

      // Check for image URL
      const text = clipboardData.getData('text');
      if (text && (text.startsWith('http://') || text.startsWith('https://'))) {
        await ingestItemFromUrl({ imageUrl: text });
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [ingestItemFromFile, ingestItemFromUrl]);

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-full h-full"
    >
      {children}

      {/* Hidden file input for manual image upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Sleek Bottom Dock Drop Hint when no garments loaded (keeps user's face unobstructed) */}
      {items.length === 0 && !isLoading && (
        <div className="absolute inset-x-3 bottom-3 flex justify-center pointer-events-none z-10">
          <div className="studio-glass-strong rounded-2xl px-4 py-3 text-center max-w-[320px] w-full shadow-2xl border-dashed border-white/20 pointer-events-auto">
            <div className="flex items-center gap-3 text-left">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-pink-500/20 to-purple-500/20 border border-pink-400/30 text-pink-300 flex items-center justify-center shrink-0">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-bold text-white leading-tight">Drag &amp; Drop a Product</h4>
                <p className="text-[10px] text-slate-400 leading-snug mt-0.5">
                  Drop from any store, paste link (Ctrl+V), or upload a photo.
                </p>
              </div>
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="mt-2.5 w-full py-1.5 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-[11px] font-semibold text-pink-200 flex items-center justify-center gap-1.5 transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5 text-pink-400" />
              <span>Upload Image from Device</span>
            </button>
          </div>
        </div>
      )}

      {/* Loading Overlay with Real-Time Detection Status */}
      {isLoading && (
        <div className="absolute inset-0 bg-black/65 backdrop-blur-md flex flex-col items-center justify-center z-30 pointer-events-auto">
          <div className="w-11 h-11 rounded-full border-2 border-pink-500 border-t-transparent animate-spin mb-3 shadow-lg shadow-pink-500/20" />
          <div className="text-xs font-semibold text-white tracking-wide max-w-[260px] text-center px-4">
            {loadingMessage || 'Processing Garment...'}
          </div>
        </div>
      )}

      {/* Dragging Active Overlay Highlight */}
      {isDragOver && (
        <div className="absolute inset-2 bg-pink-600/20 backdrop-blur-md border-2 border-dashed border-pink-400 rounded-2xl flex flex-col items-center justify-center z-40 pointer-events-none transition-all">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-pink-500 to-purple-600 text-white flex items-center justify-center shadow-2xl animate-pulse mb-3">
            <Plus className="w-7 h-7" />
          </div>
          <p className="text-sm font-bold text-white shadow-sm">Drop Item to Wear Live</p>
          <span className="text-[11px] text-pink-200 mt-1">Auto-detecting category &amp; isolating cutout</span>
        </div>
      )}
    </div>
  );
};
