// Treatment vocabulary and sample cases.
// Everything a patient sees on screen is driven from this file, so a new case
// is a few lines of data rather than a code change.

export const STATUS = {
  sound: {
    label: 'Healthy',
    patient: { color: 0xf0ecdf, roughness: 0.26, metalness: 0.0, clearcoat: 0.55 },
    clinical: 0xe8e4d8,
    counts: false,
  },
  caries: {
    label: 'Decay',
    patient: { color: 0x6b4a24, roughness: 0.78, metalness: 0.0, clearcoat: 0.1 },
    clinical: 0xd4453f,
    blurb: 'Decay is breaking down the tooth structure. Treated early it needs a simple filling.',
  },
  filling: {
    label: 'Filling',
    patient: { color: 0xdcd6c6, roughness: 0.42, metalness: 0.0, clearcoat: 0.35 },
    clinical: 0x3d7fd6,
    blurb: 'A tooth-coloured filling already restores this tooth.',
  },
  crown: {
    label: 'Crown',
    patient: { color: 0xfbf7ee, roughness: 0.12, metalness: 0.0, clearcoat: 1.0 },
    clinical: 0x2f9e7a,
    blurb: 'A crown caps the whole tooth, rebuilding its shape and protecting what is left.',
  },
  veneer: {
    label: 'Veneer',
    patient: { color: 0xfffdf7, roughness: 0.08, metalness: 0.0, clearcoat: 1.0 },
    clinical: 0x8b5cd6,
    blurb: 'A thin porcelain facing bonded to the front of the tooth for shape and colour.',
  },
  rootcanal: {
    label: 'Root canal',
    patient: { color: 0xe4d4b0, roughness: 0.34, metalness: 0.0, clearcoat: 0.5 },
    clinical: 0xe08b2f,
    blurb: 'The nerve has been treated and sealed. The tooth stays, but it needs a crown to keep it from fracturing.',
  },
  implant: {
    label: 'Implant',
    patient: { color: 0xccd5de, roughness: 0.2, metalness: 0.5, clearcoat: 0.35 },
    clinical: 0x4a5568,
    blurb: 'A titanium root is placed into the bone and a crown is fitted on top. It works like a natural tooth.',
  },
  pontic: {
    label: 'Bridge tooth',
    patient: { color: 0xfbf7ee, roughness: 0.12, metalness: 0.0, clearcoat: 1.0 },
    clinical: 0x2f9e7a,
    blurb: 'A replacement tooth suspended between two crowned neighbours.',
  },
  missing: {
    label: 'Missing',
    patient: { color: 0x9fb6d0, roughness: 0.6, metalness: 0.0, clearcoat: 0.0, opacity: 0.2 },
    clinical: 0x8fa0b5,
    ghost: true,
    blurb: 'This tooth is gone. The neighbouring teeth will drift into the gap over time.',
  },
  extract: {
    label: 'For extraction',
    patient: { color: 0x9c4038, roughness: 0.66, metalness: 0.0, clearcoat: 0.1 },
    clinical: 0xd4453f,
    blurb: 'This tooth cannot be saved and needs to be removed.',
  },
};

// Order used by the summary panel.
export const SUMMARY_ORDER = [
  'caries', 'extract', 'missing', 'filling', 'rootcanal', 'crown', 'pontic', 'veneer', 'implant',
];

const t = (status, planned, note) => ({ status, planned: !!planned, note: note || '' });

export const CASES = [
  {
    id: 'restorative',
    title: 'Full-mouth restorative plan',
    summary:
      'A typical adult mouth: old work that is holding, new decay that is not, one gap already there and one tooth that cannot be kept.',
    chart: {
      18: t('missing'), 28: t('missing'), 38: t('missing'), 48: t('missing'),

      11: t('veneer', true), 21: t('veneer', true),
      14: t('filling'),
      24: t('caries', true, 'Occlusal decay, needs a filling'),
      26: t('rootcanal'), // nerve treated years ago
      37: t('caries', true, 'Decay between the teeth'),

      36: t('implant', true, 'Implant to replace the lost molar'),
      35: t('filling'),

      46: t('pontic', true, 'Bridge tooth over the gap'),
      45: t('crown', true, 'Bridge support'),
      47: t('crown', true, 'Bridge support'),

      17: t('crown'),
      27: t('extract', true, 'Fractured below the gum'),
    },
  },
  {
    id: 'implant',
    title: 'Single missing molar',
    summary:
      'One lower molar was lost. Left alone the gap does not stay a gap — the tooth above drops down and the neighbours tip in.',
    chart: {
      18: t('missing'), 28: t('missing'), 38: t('missing'), 48: t('missing'),
      36: t('missing', false, 'Extracted two years ago'),
      37: t('filling'),
      16: t('filling'),
    },
  },
  {
    id: 'implant-done',
    title: 'Single missing molar — restored',
    summary:
      'The same mouth after treatment. A titanium root carries a crown, the gap is closed and the bite is even again.',
    chart: {
      18: t('missing'), 28: t('missing'), 38: t('missing'), 48: t('missing'),
      36: t('implant', true, 'Implant and crown'),
      37: t('filling'),
      16: t('filling'),
    },
  },
  {
    id: 'aesthetic',
    title: 'Smile design — upper front teeth',
    summary:
      'Six upper front teeth reshaped with porcelain veneers. Nothing behind the smile line is touched.',
    chart: {
      18: t('missing'), 28: t('missing'), 38: t('missing'), 48: t('missing'),
      13: t('veneer', true), 12: t('veneer', true), 11: t('veneer', true),
      21: t('veneer', true), 22: t('veneer', true), 23: t('veneer', true),
    },
  },
  {
    id: 'healthy',
    title: 'Healthy dentition',
    summary: 'A full adult set with nothing to treat — the reference to compare against.',
    chart: {
      18: t('missing'), 28: t('missing'), 38: t('missing'), 48: t('missing'),
    },
  },
];

export const ALL_FDI = [
  18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28,
  48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38,
];
