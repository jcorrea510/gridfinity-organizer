/** Trigger a browser download of `text` as a file. */
export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  downloadBlob(filename, new Blob([text], { type: `${mime};charset=utf-8` }));
}

/** Trigger a browser download of binary data or a Blob. */
export function downloadBlob(
  filename: string,
  data: Blob | Uint8Array<ArrayBuffer>,
  mime = 'application/octet-stream',
): void {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Read a File as text, rejecting files that are clearly too large. */
export function readFileAsText(file: File, maxBytes: number): Promise<string> {
  if (file.size > maxBytes) {
    return Promise.reject(
      new Error(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`),
    );
  }
  return file.text();
}
