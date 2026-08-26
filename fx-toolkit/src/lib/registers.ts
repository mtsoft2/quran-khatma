/**
 * Official financial-services registers.
 *
 * This deliberately does NOT mirror licence numbers. Register data changes —
 * firms are authorised, restricted and struck off continuously — and a stale
 * copy that says a firm is regulated when it no longer is would be worse than
 * useless. Publishing our own regulatory claims about named firms would also be
 * a claim we cannot stand behind. So the tool routes people to the source and
 * teaches them to read it.
 *
 * Only the search landing page is linked. Deep query URLs change without notice
 * and a dead link on a trust tool is worse than one extra click.
 */

export type Register = {
  id: string;
  /** Regulator's short name. */
  authority: string;
  /** Full legal name of the regulator. */
  fullName: string;
  /** ISO country codes this register is the primary authority for. */
  countries: string[];
  url: string;
  /** What the register is called, so users recognise it when they arrive. */
  registerName: string;
  /** Reference number format, where the regulator uses a recognisable one. */
  referenceFormat?: string;
};

export const REGISTERS: Register[] = [
  {
    id: 'fca', authority: 'FCA', fullName: 'Financial Conduct Authority',
    countries: ['GB'], url: 'https://register.fca.org.uk',
    registerName: 'Financial Services Register',
    referenceFormat: 'Firm Reference Number (FRN) — six digits',
  },
  {
    id: 'cysec', authority: 'CySEC', fullName: 'Cyprus Securities and Exchange Commission',
    countries: ['CY'], url: 'https://www.cysec.gov.cy/en-GB/entities/investment-firms/cypriot/',
    registerName: 'Cyprus Investment Firms register',
    referenceFormat: 'CIF licence number, e.g. 123/45',
  },
  {
    id: 'bafin', authority: 'BaFin', fullName: 'Bundesanstalt für Finanzdienstleistungsaufsicht',
    countries: ['DE'],
    url: 'https://www.bafin.de/EN/die-bafin/publikationen-daten/datenbanken-uebersichten/unternehmenssuche/unternehmenssuche_en.html',
    registerName: 'Database of companies',
  },
  {
    id: 'amf', authority: 'AMF', fullName: 'Autorité des marchés financiers',
    countries: ['FR'], url: 'https://www.regafi.fr/',
    registerName: 'REGAFI — register of financial firms',
  },
  {
    id: 'cnmv', authority: 'CNMV', fullName: 'Comisión Nacional del Mercado de Valores',
    countries: ['ES'], url: 'https://www.cnmv.es/portal/consultas/busquedaporentidad?lang=en',
    registerName: 'Search of authorised entities',
  },
  {
    id: 'consob', authority: 'CONSOB', fullName: 'Commissione Nazionale per le Società e la Borsa',
    countries: ['IT'], url: 'https://www.consob.it/', registerName: 'Registers and lists',
  },
  {
    id: 'cbi', authority: 'Central Bank of Ireland', fullName: 'Central Bank of Ireland',
    countries: ['IE'], url: 'https://registers.centralbank.ie/', registerName: 'Registers',
  },
  {
    id: 'fsma', authority: 'FSMA', fullName: 'Financial Services and Markets Authority',
    countries: ['BE'], url: 'https://www.fsma.be/en', registerName: 'Lists of regulated firms',
  },
  {
    id: 'afm', authority: 'AFM', fullName: 'Autoriteit Financiële Markten',
    countries: ['NL'], url: 'https://www.afm.nl/en/sector/registers', registerName: 'Registers',
  },
  {
    id: 'cssf', authority: 'CSSF', fullName: 'Commission de Surveillance du Secteur Financier',
    countries: ['LU'], url: 'https://supervisedentities.apps.cssf.lu/', registerName: 'Supervised entities',
  },
  {
    id: 'mfsa', authority: 'MFSA', fullName: 'Malta Financial Services Authority',
    countries: ['MT'], url: 'https://www.mfsa.mt/financial-services-register/',
    registerName: 'Financial Services Register',
  },
  {
    id: 'knf', authority: 'KNF', fullName: 'Komisja Nadzoru Finansowego',
    countries: ['PL'], url: 'https://www.knf.gov.pl/en/', registerName: 'Entity register',
  },
  {
    id: 'esma', authority: 'ESMA', fullName: 'European Securities and Markets Authority',
    countries: [
      'AT', 'BG', 'HR', 'CZ', 'DK', 'EE', 'FI', 'GR', 'HU', 'LV', 'LT', 'PT',
      'RO', 'SK', 'SI', 'SE', 'NO', 'IS', 'LI',
    ],
    url: 'https://registers.esma.europa.eu/',
    registerName: 'EEA-wide registers, including investment firms',
  },
  {
    id: 'finra', authority: 'FINRA', fullName: 'Financial Industry Regulatory Authority',
    countries: ['US'], url: 'https://brokercheck.finra.org/', registerName: 'BrokerCheck',
    referenceFormat: 'CRD number',
  },
  {
    id: 'nfa', authority: 'NFA', fullName: 'National Futures Association',
    countries: ['US'], url: 'https://www.nfa.futures.org/basicnet/',
    registerName: 'BASIC — the register covering US retail forex',
    referenceFormat: 'NFA ID number',
  },
  {
    id: 'asic', authority: 'ASIC', fullName: 'Australian Securities and Investments Commission',
    countries: ['AU'], url: 'https://asic.gov.au/', registerName: 'Professional registers',
    referenceFormat: 'AFS Licence number',
  },
  {
    id: 'fma-nz', authority: 'FMA', fullName: 'Financial Markets Authority',
    countries: ['NZ'], url: 'https://www.fma.govt.nz/', registerName: 'Financial Service Providers Register',
  },
  {
    id: 'fsca', authority: 'FSCA', fullName: 'Financial Sector Conduct Authority',
    countries: ['ZA'], url: 'https://www.fsca.co.za/', registerName: 'List of regulated entities',
    referenceFormat: 'FSP number',
  },
  {
    id: 'sca', authority: 'SCA', fullName: 'Securities and Commodities Authority',
    countries: ['AE'], url: 'https://www.sca.gov.ae/', registerName: 'Licensed companies',
  },
  {
    id: 'dfsa', authority: 'DFSA', fullName: 'Dubai Financial Services Authority',
    countries: ['AE'], url: 'https://www.dfsa.ae/public-register', registerName: 'Public Register (DIFC firms)',
  },
  {
    id: 'fsra', authority: 'FSRA', fullName: 'Financial Services Regulatory Authority',
    countries: ['AE'], url: 'https://www.adgm.com/public-registers', registerName: 'Public Registers (ADGM firms)',
  },
  {
    id: 'mas', authority: 'MAS', fullName: 'Monetary Authority of Singapore',
    countries: ['SG'], url: 'https://eservices.mas.gov.sg/fid', registerName: 'Financial Institutions Directory',
  },
  {
    id: 'ciro', authority: 'CIRO', fullName: 'Canadian Investment Regulatory Organization',
    countries: ['CA'], url: 'https://www.ciro.ca/', registerName: 'Dealers we regulate',
  },
  {
    id: 'fsa-jp', authority: 'FSA', fullName: 'Financial Services Agency',
    countries: ['JP'], url: 'https://www.fsa.go.jp/en/', registerName: 'Registered financial institutions',
  },
];

/** Registers that are the primary authority for a country. */
export function registersFor(country: string | null): Register[] {
  if (!country) return [];
  return REGISTERS.filter((r) => r.countries.includes(country));
}

/** Everything else, for the full list. */
export function otherRegisters(country: string | null): Register[] {
  const local = new Set(registersFor(country).map((r) => r.id));
  return REGISTERS.filter((r) => !local.has(r.id));
}

/**
 * What to check once the register page is open. Ordered by how often each one
 * catches a problem in practice.
 */
export const VERIFICATION_STEPS = [
  {
    title: 'Match the legal entity, not the brand',
    detail:
      'Brokers trade under brand names that differ from the authorised entity. The register entry must name the company you are actually contracting with — check the small print in the footer or the client agreement, not the logo at the top of the page.',
  },
  {
    title: 'Check the permissions, not just the presence',
    detail:
      'Being on a register is not the same as being permitted to do what the firm is offering you. A firm authorised only to arrange deals cannot hold your money. Read what the entry says the firm may actually do.',
  },
  {
    title: 'Compare the contact details against the website',
    detail:
      'A cloned firm copies a real authorised firm\'s name and reference number but substitutes its own phone number, email and bank details. If the contact details on the website do not match the register exactly, treat that as the answer.',
  },
  {
    title: 'Check the status and any restrictions',
    detail:
      'Entries show whether a firm is currently authorised, and whether restrictions or requirements have been imposed. A firm that was authorised in the past will still appear — check the dates.',
  },
  {
    title: 'Search the regulator\'s warning list too',
    detail:
      'Regulators publish lists of firms they have warned about. A firm absent from the register and present on the warning list is not a paperwork problem, it is the whole answer.',
  },
] as const;
