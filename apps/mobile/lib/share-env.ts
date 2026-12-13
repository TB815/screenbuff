import * as Clipboard from "expo-clipboard";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { publicEnv } from "./env";
import type { ShareEnv } from "./share-card";
import { supabase } from "./supabase";

/** Deletes a file if it can; a leftover in the cache folder is harmless. */
function removeQuietly(file: File) {
  try {
    if (file.exists) file.delete();
  } catch {
    // best effort
  }
}

/** The phone's real powers for sharing a card (expo-file-system, expo-sharing, expo-clipboard). */
export function phoneShareEnv(): ShareEnv {
  return {
    siteUrl: publicEnv().SITE_URL,
    async accessToken() {
      const { data } = await supabase().auth.getSession();
      return data.session?.access_token ?? null;
    },
    async download(url, headers, fileName, signal) {
      const target = new File(new Directory(Paths.cache), fileName);
      try {
        const file = await File.downloadFileAsync(url, target, {
          headers,
          idempotent: true,
          signal,
        });
        return file.uri;
      } catch (error) {
        // A cancelled or failed download can leave half a file behind.
        removeQuietly(target);
        throw error;
      }
    },
    async share(uri) {
      if (!(await Sharing.isAvailableAsync())) throw new Error("sharing unavailable");
      await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Share card" });
    },
    remove(uri) {
      removeQuietly(new File(uri));
    },
    async copy(text) {
      if (!(await Clipboard.setStringAsync(text))) throw new Error("copy failed");
    },
  };
}
