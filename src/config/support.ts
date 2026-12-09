/**
 * The support address shown with payment problems (UI spec F8b.1). A build setting, because the
 * owner hasn't chosen it yet: while `VITE_SUPPORT_EMAIL` is unset the line is left out rather than
 * showing a made-up address. Set it before Lexly takes real payments (E2, E4).
 */
export const supportEmail: string | null = (() => {
  const value = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
  return value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null;
})();
