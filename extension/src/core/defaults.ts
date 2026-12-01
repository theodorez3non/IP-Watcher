export const DEFAULT_IPV4_PROVIDERS = [
  'https://api.ipify.org',
  'https://ipv4.icanhazip.com',
  'https://checkip.amazonaws.com',
];

export const DEFAULT_IPV6_PROVIDERS = ['https://api6.ipify.org', 'https://ipv6.icanhazip.com'];

export const MIN_INTERVAL_S = 5;
export const MAX_INTERVAL_S = 300;
export const DEFAULT_INTERVAL_S = 10;

/** Each service's own Cloudflare trace page reports the address that service sees for us. */
export const DEFAULT_PROBES = [
  { name: 'Claude', url: 'https://api.anthropic.com/cdn-cgi/trace' },
  { name: 'OpenAI / Codex', url: 'https://api.openai.com/cdn-cgi/trace' },
];
