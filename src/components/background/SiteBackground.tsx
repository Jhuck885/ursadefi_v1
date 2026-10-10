import { VARIANTS, buildArt, type BgVariant } from '@/lib/site-background';

/**
 * One background for every screen, with a per-page variant. Inline SVG + CSS only.
 * Colours come from CSS variables, so it follows the site's light/dark theme.
 * `contained` renders it inside its parent (e.g. the dashboard banner) instead of fixed to the viewport.
 */
export default function SiteBackground({ variant, contained = false }: { variant: BgVariant; contained?: boolean }) {
  const spec = VARIANTS[variant];
  const { nodes, edges } = buildArt(spec);
  const d = edges.map(([a, b]) => `M${nodes[a].x} ${nodes[a].y}L${nodes[b].x} ${nodes[b].y}`).join('');
  const fadeSide = spec.side === 'left' ? 'to left' : spec.side === 'top' ? 'to top' : 'to right';

  return (
    <div
      aria-hidden
      data-testid="site-bg"
      data-variant={variant}
      className={`site-bg site-bg--${spec.strength} site-bg--${spec.hue}${contained ? ' site-bg--contained' : ''}`}
      style={{
        ['--glow-x' as string]: `${spec.glow.x}%`,
        ['--glow-y' as string]: `${spec.glow.y}%`,
        ['--grid-size' as string]: spec.grid ? `${spec.grid}px` : '0px',
        ['--fade-dir' as string]: fadeSide,
      }}
    >
      {spec.grid > 0 && <div className="site-bg__grid" />}
      <svg className="site-bg__art" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        <path className="site-bg__edges" d={d} />
        {spec.motif === 'blocks' && (
          <g className="site-bg__motif">
            {Array.from({ length: 6 }, (_, k) => (
              <g key={k}>
                <rect x={spec.side === 'left' ? 120 + k * 96 : 820 + k * 96} y={spec.side === 'top' ? 360 : 790} width={72} height={30} rx={5} />
                {k < 5 && <path d={`M${(spec.side === 'left' ? 192 : 892) + k * 96} ${spec.side === 'top' ? 375 : 805}h24`} />}
              </g>
            ))}
          </g>
        )}
        {spec.motif === 'rings' && (
          <g className="site-bg__motif">
            {[140, 240, 360].map((rr) => (
              <circle key={rr} cx={spec.side === 'left' ? 240 : 1200} cy={spec.glow.y > 50 ? 700 : 220} r={rr} />
            ))}
          </g>
        )}
        {spec.motif === 'lines' && (
          <g className="site-bg__motif">
            {[0, 1, 2].map((k) => (
              <path key={k} d={`M0 ${560 + k * 90} C 360 ${500 + k * 70}, 720 ${640 + k * 40}, 1440 ${520 + k * 80}`} />
            ))}
          </g>
        )}
        <g className="site-bg__nodes">
          {nodes.map((n, i) => (
            <circle key={i} cx={n.x} cy={n.y} r={n.r} />
          ))}
        </g>
      </svg>
      <div className="site-bg__fade" />
    </div>
  );
}
