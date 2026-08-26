/** The tool catalogue. Navigation, the home page and /tools all read from here. */

export type Tool = {
  href: string;
  name: string;
  /** Short label for navigation. */
  short: string;
  blurb: string;
  /** Grouping on the tools index. */
  group: 'Risk and sizing' | 'Analysis' | 'Due diligence';
};

export const TOOLS: Tool[] = [
  {
    href: '/tools/position-size-calculator',
    name: 'Position Size Calculator',
    short: 'Position size',
    blurb:
      'The lot size that keeps your loss at the risk you chose, plus margin, effective leverage, and whether a UK or EEA retail account may open it.',
    group: 'Risk and sizing',
  },
  {
    href: '/tools/statement-analyser',
    name: 'Statement Analyser',
    short: 'Statement analyser',
    blurb:
      'Upload an MT4, MT5 or cTrader export and see what your trading actually costs — commission and swap as a share of your gross winnings.',
    group: 'Analysis',
  },
  {
    href: '/tools/prop-firm-simulator',
    name: 'Prop Firm Challenge Simulator',
    short: 'Prop simulator',
    blurb:
      'Your probability of passing an evaluation before you pay the fee, from the profit target, both loss limits and your own trading model.',
    group: 'Analysis',
  },
  {
    href: '/tools/risk-of-ruin-calculator',
    name: 'Risk of Ruin Calculator',
    short: 'Risk of ruin',
    blurb:
      'The chance a losing streak ends the account before your edge plays out, and how sharply it falls when you cut risk per trade.',
    group: 'Risk and sizing',
  },
  {
    href: '/tools/pip-value-calculator',
    name: 'Pip Value Calculator',
    short: 'Pip value',
    blurb:
      'What one pip is worth on your position in your own account currency, with the conversion handled for you.',
    group: 'Risk and sizing',
  },
  {
    href: '/tools/margin-calculator',
    name: 'Margin Calculator',
    short: 'Margin',
    blurb:
      'The equity a position ties up at any leverage, next to what the same position needs under the retail caps.',
    group: 'Risk and sizing',
  },
  {
    href: '/tools/broker-licence-checker',
    name: 'Broker Licence Checker',
    short: 'Licence checker',
    blurb:
      'Find the official register for where you live and learn to read what it tells you — including how clone firms work.',
    group: 'Due diligence',
  },
];

export const TOOL_GROUPS = ['Risk and sizing', 'Analysis', 'Due diligence'] as const;

export const toolsInGroup = (group: string): Tool[] =>
  TOOLS.filter((t) => t.group === group);
