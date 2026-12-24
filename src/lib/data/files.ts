import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isNativeApp } from "@/lib/native/platform";

export type SaveResult = { ok: true; location: string } | { ok: false; reason: string };

/**
 * Put a file somewhere the user can keep it.
 *
 * In the app: write it into Documents, then open the share sheet so it can also
 * go to Drive, mail, or a chat — the ways people actually keep a backup. In a
 * browser: an ordinary download.
 */
export async function saveTextFile(filename: string, text: string): Promise<SaveResult> {
  if (isNativeApp()) {
    let location = `Documents/${filename}`;
    let uri: string | null = null;
    try {
      const written = await Filesystem.writeFile({
        path: filename,
        data: text,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      uri = written.uri;
    } catch {
      // Some Android builds refuse the public Documents directory; the app's
      // own cache still lets the share sheet hand the file out.
      try {
        const written = await Filesystem.writeFile({
          path: filename,
          data: text,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        uri = written.uri;
        location = "Shared from Felt";
      } catch (err) {
        return {
          ok: false,
          reason: err instanceof Error ? err.message : "The app could not write the file.",
        };
      }
    }

    await Share.share({
      title: filename,
      url: uri ?? undefined,
      dialogTitle: "Save or send your Felt journal",
    }).catch(() => undefined);
    return { ok: true, location };
  }

  try {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { ok: true, location: "your downloads" };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "This browser blocked the download.",
    };
  }
}

export type Picked = { ok: true; name: string; text: string } | { ok: false; reason: string } | null;

/** The system file picker, through a plain file input — works in the WebView too. */
export function pickTextFile(): Promise<Picked> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve({ ok: false, reason: "No file picker here." });
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json,text/plain";
    input.style.display = "none";

    let settled = false;
    const finish = (value: Picked) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };

    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => finish({ ok: true, name: file.name, text: String(reader.result ?? "") });
      reader.onerror = () => finish({ ok: false, reason: "That file could not be read." });
      reader.readAsText(file);
    });

    // Cancelling the picker fires no event in most browsers; clean up on return
    // to the page instead of leaving a detached input behind.
    window.addEventListener(
      "focus",
      () => setTimeout(() => finish(null), 1_500),
      { once: true },
    );

    document.body.append(input);
    input.click();
  });
}
