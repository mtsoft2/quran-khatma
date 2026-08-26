/**
 * Geo-gated monetisation policy.
 *
 * The single rule this file exists to enforce:
 *   never render a broker-specific paid promotion to a UK or EEA retail visitor.
 *
 * A broker affiliate link is a "financial promotion" under s21 FSMA (UK) and is
 * caught by MiFID II marketing rules (EEA). Communicating one without being
 * authorised — or without an authorised firm approving it — is an offence.
 * Nothing else on the site is affected: the tools, content and every non-broker
 * offer render identically for everyone.
 *
 * Non-broker offers are NOT financial promotions and are unrestricted:
 *   - prop firms selling simulated-account evaluations (no client money, no live
 *     execution, so outside the perimeter — see the caveat in README.md)
 *   - software, charting platforms, VPS and data feeds
 *   - payment/FX-transfer services (money remittance is not a controlled activity)
 */

/** UK + EU-27 + EEA. Broker offers are never served to these. */
export const BROKER_RESTRICTED = new Set([
  'GB', // United Kingdom
  // EU-27
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR',
  'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK',
  'SI', 'ES', 'SE',
  // EEA (not EU, but the same product-intervention and marketing regime applies)
  'NO', 'IS', 'LI',
  // UK Crown Dependencies — cautious inclusion, their regimes mirror the UK's
  'JE', 'GG', 'IM',
]);

export type Offers = {
  /** CFD/forex broker affiliate links. Restricted. */
  brokers: boolean;
  /** Prop-firm evaluations. Currently outside the regulatory perimeter. */
  propFirms: boolean;
  /** Charting, journals, backtesters. Not a financial promotion. */
  software: boolean;
  /** VPS, latency hosting, data. Not a financial promotion. */
  infrastructure: boolean;
  /** Programmatic display inventory. */
  ads: boolean;
};

/**
 * Resolve which offer types may be rendered for a visitor.
 *
 * Fails closed: an unknown or unresolvable country gets the restricted set. Losing
 * revenue on a handful of unresolved IPs is cheap; communicating an unlawful
 * promotion is not.
 */
export function offersFor(country: string | null): Offers {
  const restricted = country === null || BROKER_RESTRICTED.has(country);
  return {
    brokers: !restricted,
    propFirms: true,
    software: true,
    infrastructure: true,
    ads: true,
  };
}

/** True when broker offers are withheld — useful for analytics and debugging. */
export function isRestricted(country: string | null): boolean {
  return country === null || BROKER_RESTRICTED.has(country);
}
