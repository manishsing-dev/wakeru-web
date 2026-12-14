export interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
}

export async function shareContent(
  payload: SharePayload,
): Promise<{ method: 'web-share' | 'clipboard'; copied: boolean }> {
  const fallbackText = [payload.title, payload.text, payload.url]
    .filter(Boolean)
    .join('\n');

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload);
      return { method: 'web-share', copied: false };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return { method: 'web-share', copied: false };
      }
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    await navigator.clipboard.writeText(payload.url || fallbackText);
    return { method: 'clipboard', copied: true };
  }

  return { method: 'clipboard', copied: false };
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return Boolean(copied);
    } catch {
      return false;
    }
  }
  return false;
}
