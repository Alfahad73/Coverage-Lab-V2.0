/** CL_ONLINE_MAPS=off keeps the page from contacting any map service. */
export const onlineMaps = () => !["off", "false", "0", "no"].includes((process.env.CL_ONLINE_MAPS ?? "").trim().toLowerCase());
