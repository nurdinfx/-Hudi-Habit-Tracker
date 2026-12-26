import React, { useRef, useState } from 'react';
import { ImagePlus, Trash2, Loader2 } from 'lucide-react';

/**
 * Compresses an uploaded image file in-browser (max 960px wide, JPEG quality 0.8)
 * so it uploads fast on mobile networks and stays lightweight in Supabase PostgreSQL.
 */
export async function compressImageToDataUrl(file: File, maxWidth = 960, quality = 0.8): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Fadlan dooro fayl sawir ah (JPG, PNG, WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Sawirka lama akhrin karin.'));
      el.src = objectUrl;
    });

    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas error');
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    // Extra safety shrink if still large
    if (dataUrl.length > 520000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.62);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ImagePicker({
  value,
  onChange,
  label = 'Sawir (Cover Image — ikhtiyaari)',
}: {
  value: string | null;
  onChange: (next: string | null) => void;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onChange(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
        {label}
      </label>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
      />

      {value ? (
        <div className="group relative overflow-hidden rounded-2xl border border-slate-300 dark:border-slate-700">
          <img src={value} alt="Preview" className="h-36 w-full object-cover" />
          <div className="absolute inset-0 flex items-end justify-end gap-2 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent p-2.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-xl bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-900 shadow transition hover:bg-white"
            >
              Beddel
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="rounded-xl bg-rose-500/90 p-1.5 text-white shadow transition hover:bg-rose-500"
              aria-label="Remove image"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 py-5 text-xs font-medium text-slate-500 transition hover:border-cyan-500 hover:text-cyan-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400"
        >
          {busy ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
              <span>Sawirka waa la diyaarinayaa...</span>
            </>
          ) : (
            <>
              <ImagePlus className="h-6 w-6 text-cyan-400" />
              <span>Taabo si aad sawir uga soo doorato</span>
              <span className="text-[10px] text-slate-400">JPG, PNG, WebP (si toos ah ayaa loo fududaynayaa)</span>
            </>
          )}
        </button>
      )}
      {error && <p className="mt-1 text-[11px] text-rose-500">{error}</p>}
    </div>
  );
}
