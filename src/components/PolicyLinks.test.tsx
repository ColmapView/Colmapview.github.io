import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PolicyLinks } from './PolicyLinks';

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe.each(['/', '/dev/', '/latest/', '/v1.2.3/'])('policy links mounted at %s', base => {
  it.each([
    { name: 'account', aboutLabel: undefined, className: '', labels: ['Privacy', 'Terms'] },
    { name: 'About panel', aboutLabel: 'Website', className: 'hotkey-help-about-policies', labels: ['Website', 'Privacy', 'Terms'] },
  ])('preserves the $name navigation and links', ({ aboutLabel, className, labels }) => {
    vi.stubEnv('BASE_URL', base);
    render(<PolicyLinks aboutLabel={aboutLabel} className={className} />);
    const nav = screen.getByRole('navigation', { name: 'Information and policies' });
    expect(nav.className).toBe(`flex flex-wrap items-center justify-start gap-x-3 text-xs text-ds-muted ${className}`);
    const links = within(nav).getAllByRole('link');
    expect(links.map(link => link.textContent)).toEqual(labels);
    const files = aboutLabel ? ['about.html', 'privacy.html', 'terms.html'] : ['privacy.html', 'terms.html'];
    expect(links.map(link => link.getAttribute('href'))).toEqual(files.map(file => base + file));
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link).toHaveAttribute('class', 'policy-link');
    }
  });
});
