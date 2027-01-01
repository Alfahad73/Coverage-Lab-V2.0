/** CL_ONLINE_MAPS=off keeps the page from contacting any map service. */
export const onlineMaps = () => !["off", "false", "0", "no"].includes((process.env.CL_ONLINE_MAPS ?? "").trim().toLowerCase());
/** Esri's keyless tiles are for trying the map out; check Esri's terms before turning this on for others. */
export const esriKeyless = () => process.env.CL_ESRI_KEYLESS?.trim().toLowerCase() === "on";
