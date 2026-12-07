const PUBLIC_ORIGIN = "https://usfootyindex.com";

// Only public site routes belong in a card link. Do not leak preview/host URLs.
export function publicShareUrl(path) {
  if (typeof path !== "string" || !path || /[\\\u0000-\u0020\u007f]/.test(path)) return null;
  if (!(path.startsWith("/") && !path.startsWith("//")) && !path.startsWith(PUBLIC_ORIGIN+"/")) return null;
  try {
    const parsed = new URL(path,PUBLIC_ORIGIN);
    return parsed.origin === PUBLIC_ORIGIN && !parsed.username && !parsed.password ? parsed.href : null;
  } catch { return null; }
}

export function pngFilename(filename = "usa-footy-index") {
  const stem = String(filename).replace(/\.png$/i,"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
    .toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,90);
  return (stem || "usa-footy-index") + ".png";
}

export async function prepareShareImage(makeImage) {
  const image = await makeImage();
  const blob = image instanceof Blob ? image : typeof image?.toBlob === "function"
    ? await new Promise(resolve => image.toBlob(resolve,"image/png")) : null;
  if (!(blob instanceof Blob) || !blob.size || blob.type !== "image/png") throw new Error("The PNG could not be prepared.");
  return blob;
}

function canShare(native,data) {
  try {
    return !!data && typeof native?.share === "function" &&
      (typeof native.canShare !== "function" || native.canShare(data));
  } catch { return false; }
}

export function linkShareData(native,{url,title,text}={}) {
  const link = publicShareUrl(url);
  if (!link) return null;
  const data = {url:link,...(title?{title}:{}),...(text?{text}:{})};
  return canShare(native,data) ? data : canShare(native,{url:link}) ? {url:link} : null;
}

export function fileShareData(native,blob,{url,title,text,filename}={},FileType=globalThis.File) {
  // Require explicit file capability. Some browsers offer URL-only Web Share.
  if (typeof FileType !== "function" || typeof native?.canShare !== "function" ||
      !(blob instanceof Blob) || !blob.size || blob.type !== "image/png") return null;
  const files = [new FileType([blob],pngFilename(filename),{type:"image/png"})];
  const link = publicShareUrl(url);
  const withDetails = {files,...(title?{title}:{}),...(text?{text}:{}),...(link?{url:link}:{})};
  return canShare(native,withDetails) ? withDetails : canShare(native,{files}) ? {files} : null;
}

export function startNativeShare(native,data) {
  // Invoke share synchronously inside the user click, not after PNG generation.
  if (!data || typeof native?.share !== "function") return Promise.resolve("unavailable");
  try {
    return Promise.resolve(native.share(data)).then(()=> "opened",error=>error?.name==="AbortError"?"cancelled":"failed");
  } catch (error) { return Promise.resolve(error?.name==="AbortError"?"cancelled":"failed"); }
}

export function downloadShareImage(blob, filename, target=globalThis) {
  const url = target.URL.createObjectURL(blob);
  const a = target.document.createElement("a");
  a.href = url;
  a.download = pngFilename(filename);
  try {
    target.document.body.appendChild(a);
    a.click();
  } finally {
    a.remove();
    // Give mobile Safari enough time to hand the object URL to Downloads.
    target.setTimeout(()=>target.URL.revokeObjectURL(url),60_000);
  }
}
