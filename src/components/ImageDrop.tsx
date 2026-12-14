import { useRef, useState, type DragEvent } from "react";
import { formatBytes } from "../lib/bytes";
import type { LoadedImage } from "../lib/image";

interface ImageDropProps {
  id: string;
  label: string;
  hint: string;
  image: LoadedImage | null;
  busy?: boolean;
  onFile: (file: File) => void;
  onClear: () => void;
}

export function ImageDrop({
  id,
  label,
  hint,
  image,
  busy = false,
  onFile,
  onClear,
}: ImageDropProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function accept(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  }

  return (
    <div
      className={`dropzone ${dragging ? "is-dragging" : ""} ${image ? "has-image" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={accept}
      data-testid={`${id}-dropzone`}
    >
      <input
        ref={inputRef}
        id={id}
        className="visually-hidden"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/bmp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = "";
        }}
      />
      <i className="corner corner-tl" aria-hidden="true" />
      <i className="corner corner-tr" aria-hidden="true" />
      <i className="corner corner-bl" aria-hidden="true" />
      <i className="corner corner-br" aria-hidden="true" />

      {image ? (
        <div className="dropzone-loaded">
          <div className="preview-frame">
            <img src={image.previewUrl} alt={`Preview of ${image.name}`} />
            {busy ? <span className="preview-scan">processing</span> : null}
          </div>
          <div className="image-meta">
            <p className="image-name" title={image.name}>
              {image.name}
            </p>
            <p className="image-dims">
              {image.width} × {image.height} · {formatBytes(image.size)} ·{" "}
              {image.type.replace("image/", "").toUpperCase()}
            </p>
            <div className="dropzone-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => inputRef.current?.click()}
              >
                Replace image
              </button>
              <span aria-hidden="true">/</span>
              <button type="button" className="text-button danger" onClick={onClear}>
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="dropzone-empty"
          onClick={() => inputRef.current?.click()}
        >
          <span className="dropzone-glyph" aria-hidden="true">
            +
          </span>
          <span className="dropzone-label">{label}</span>
          <span className="dropzone-hint">{hint}</span>
          <span className="dropzone-browse">[ browse files ]</span>
        </button>
      )}
      {busy ? <span className="dropzone-busy">reading pixels…</span> : null}
    </div>
  );
}
