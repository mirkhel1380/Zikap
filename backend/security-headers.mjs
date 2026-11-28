// Restrict unused browser capabilities without changing payment or API flows.
export const transportSecurity = Object.freeze({
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
});
