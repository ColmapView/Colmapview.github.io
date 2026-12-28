import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FooterBranding } from './FooterBranding';

afterEach(cleanup);

describe('FooterBranding', () => {
  it('provides accessible names for all social links', () => {
    render(<FooterBranding />);

    expect(screen.getByRole('link', { name: 'Opsiclear' })).toHaveAttribute('href', 'https://opsiclear.com');
    expect(screen.getByRole('link', { name: 'OpsiClear on X' })).toHaveAttribute('href', 'https://x.com/OpsiClear');
    expect(screen.getByRole('link', { name: 'OpsiClear on LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/company/opsiclear');
    expect(screen.getByRole('link', { name: 'ColmapView on GitHub' })).toHaveAttribute('href', 'https://github.com/ColmapView/colmapview.github.io');
  });
});
