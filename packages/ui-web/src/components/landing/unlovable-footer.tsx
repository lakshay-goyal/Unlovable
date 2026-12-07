import { ArrowUpRightIcon, FlameIcon } from 'lucide-react';

import { unlovableLandingConfig } from '../../config/unlovable-landing-config';
import { cn } from '../../lib/utils';

import type { FooterLink } from '@repo/shared-types/service-integrations/constants/ui';

const { brand, footer } = unlovableLandingConfig;

const externalProps = (link: FooterLink) =>
  link.external === true ? { rel: 'noreferrer', target: '_blank' } : {};

/**
 * Site footer painted on an illustrated sky.
 * `seamlessTop`: the section above already ends in the footer's sky colour (the landing CTA),
 * so skip the cream fade and tighten the top padding instead of drawing a second horizon.
 */
export const UnlovableFooter = ({
  className,
  seamlessTop = false,
}: {
  className?: string;
  seamlessTop?: boolean;
}) => (
  <footer
    id="footer"
    className={cn(
      'bg-sky text-ink relative isolate flex min-h-[560px] flex-col overflow-hidden sm:min-h-[620px]',
      className
    )}
  >
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      <img
        alt=""
        className="absolute inset-0 size-full object-cover object-bottom"
        decoding="async"
        loading="lazy"
        src="/illustrations/footer-landscape.svg"
      />
      {seamlessTop ? null : (
        /* Ease the cream page into the illustrated sky. */
        <div className="from-cream absolute inset-x-0 top-0 h-16 bg-gradient-to-b to-transparent" />
      )}
    </div>

    <div
      className={cn(
        'mx-auto grid w-full max-w-[1180px] gap-10 px-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16',
        seamlessTop ? 'pt-10 lg:pt-12' : 'pt-24 lg:pt-28'
      )}
    >
      <div className="max-w-sm">
        <a
          aria-label={`${brand.name} home`}
          className="focus-visible:shadow-glow inline-flex items-center gap-2.5 rounded-full outline-none"
          href="/"
        >
          <span className="bg-paper shadow-soft flex size-10 -rotate-6 items-center justify-center rounded-[13px]">
            <FlameIcon aria-hidden="true" className="fill-coral text-coral size-5" />
          </span>
          <span className="font-display text-ink text-[32px] leading-none">{brand.name}</span>
        </a>
        <p className="text-ink/85 mt-4 text-[15px] leading-relaxed font-medium">
          {footer.description}
        </p>
      </div>

      <nav
        aria-label="Footer"
        className="grid grid-cols-2 gap-x-10 gap-y-8 sm:grid-cols-3 sm:gap-x-14"
      >
        {footer.columns.map((column) => (
          <div key={column.title}>
            <h2 className="text-ink text-[15px] font-semibold">{column.title}</h2>
            <ul className="mt-4 space-y-2.5">
              {column.links.map((link) => (
                <li key={link.label}>
                  <a
                    className="group/link text-ink/80 hover:text-ink focus-visible:shadow-glow inline-flex items-center gap-1 rounded-md text-[15px] font-medium transition-colors outline-none"
                    href={link.href}
                    {...externalProps(link)}
                  >
                    {link.label}
                    {link.external === true ? (
                      <ArrowUpRightIcon
                        aria-hidden="true"
                        className="size-3.5 opacity-60 transition-transform group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5"
                      />
                    ) : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>

    <div className="mx-auto mt-auto w-full max-w-[1180px] px-4 pt-16 pb-6 sm:px-8 sm:pb-8">
      <div className="bg-paper/75 text-ink-soft shadow-soft flex flex-col items-center justify-between gap-3 rounded-[22px] px-5 py-3 text-sm backdrop-blur-md sm:flex-row sm:rounded-full">
        <p>
          {footer.copyright} <span aria-hidden="true">·</span> {footer.credit}
        </p>
        <ul className="flex items-center gap-5">
          {footer.bottomLinks.map((link) => (
            <li key={link.label}>
              <a
                className="hover:text-coral-deep focus-visible:shadow-glow rounded-md font-medium transition-colors outline-none"
                href={link.href}
                {...externalProps(link)}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  </footer>
);
