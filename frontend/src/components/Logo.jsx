import { COCOON, LEAF, LOGO } from '../logo';

// The leaf and wordmark take the text colour, so one drawing serves light and dark surfaces.
export function Symbol(props) {
  return <svg viewBox="22 30 194 194" aria-hidden="true" {...props}>
    <g transform="translate(-13 4)"><path fill="currentColor" d={LEAF} /><path fill="#D9A23A" d={COCOON} /></g>
  </svg>;
}

export function Logo({ lang, ...props }) {
  const { text, horizontal: h } = LOGO[lang];
  return <svg viewBox={`0 36 ${h.w} 184`} role="img" aria-label={lang === 'kn' ? 'ರೇಷ್ಮೆ ಟ್ರ್ಯಾಕ್' : 'ReshmeTrack'} {...props}>
    <g transform={h.symbol}><path fill="currentColor" d={LEAF} /><path fill="#D9A23A" d={COCOON} /></g>
    <path fill="currentColor" transform={h.word} d={text} />
  </svg>;
}
