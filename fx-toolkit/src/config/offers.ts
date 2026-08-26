/**
 * Affiliate offer inventory.
 *
 * Every offer declares a `kind`, and `kind` alone decides whether it may be shown
 * to a given visitor — see config/monetization.ts. Adding a new partner means
 * adding a row here; it never means touching the geo logic.
 *
 * All entries below are PLACEHOLDERS with dead links. Replace `url` with real
 * tracking links as partnerships are signed. Nothing renders a live link until
 * `enabled` is set to true.
 */

export type OfferKind = 'broker' | 'propFirm' | 'software' | 'infrastructure';

export type Offer = {
  id: string;
  kind: OfferKind;
  name: string;
  /** One line on what the visitor gets. No performance or profit claims. */
  pitch: string;
  cta: string;
  url: string;
  /** Set true once a real tracking link is in place. */
  enabled: boolean;
};

export const OFFERS: Offer[] = [
  {
    id: 'broker-placeholder',
    kind: 'broker',
    name: 'Broker partner',
    pitch: 'Compare spreads and overnight financing on the pairs you actually trade.',
    cta: 'View brokers',
    url: '#',
    enabled: false,
  },
  {
    id: 'prop-placeholder',
    kind: 'propFirm',
    name: 'Prop evaluation',
    pitch: 'Trade a simulated evaluation account and keep a share of simulated profits.',
    cta: 'Compare evaluations',
    url: '#',
    enabled: false,
  },
  {
    id: 'charting-placeholder',
    kind: 'software',
    name: 'Charting platform',
    pitch: 'Charts, alerts and backtesting that work with the numbers on this page.',
    cta: 'See plans',
    url: '#',
    enabled: false,
  },
  {
    id: 'vps-placeholder',
    kind: 'infrastructure',
    name: 'Trading VPS',
    pitch: 'Low-latency hosting so automated strategies keep running when your machine does not.',
    cta: 'Check latency',
    url: '#',
    enabled: false,
  },
];

/** Offers of a given kind that have a live tracking link. */
export function offersOfKind(kind: OfferKind): Offer[] {
  return OFFERS.filter((o) => o.kind === kind && o.enabled);
}
