// A display preference, not an authorization boundary. This also redacts
// direct links opened in this browser while the user previews a share.
export function setSharePreference(mask: boolean) {
  try {
    const port = location.port || (location.protocol === "https:" ? "443" : "80");
    document.cookie = "cl_share_" + port + "=" + (mask ? "1" : "") +
      "; Path=/; SameSite=Strict; Max-Age=" + (mask ? "31536000" : "0") +
      (location.protocol === "https:" ? "; Secure" : "");
  } catch {}
}
