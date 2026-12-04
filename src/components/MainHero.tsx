import { EDITORIAL_HERO } from '../data/editorialMedia'

interface MainHeroProps {
  onExploreCollection: () => void
  onOpenStudio: () => void
}

export function MainHero({ onExploreCollection, onOpenStudio }: MainHeroProps) {
  const isDarkHeroText =
    EDITORIAL_HERO.theme === 'dark' || EDITORIAL_HERO.theme === 'blush-noir'

  return (
    <section
      id="top"
      className={`ed-hero${isDarkHeroText ? ' is-dark' : ''}${
        EDITORIAL_HERO.theme === 'blush-noir' ? ' is-blush-noir' : ''
      }`}
      aria-label="ÉN Floral Studio"
    >
      <div className="ed-hero-media">
        <picture>
          <source media="(max-width: 900px)" srcSet={EDITORIAL_HERO.mobileSrc} />
          <img
            src={EDITORIAL_HERO.desktopSrc}
            alt={EDITORIAL_HERO.alt}
            width={2752}
            height={1664}
            className="ed-hero-img"
            loading="eager"
            decoding="async"
            fetchPriority="high"
          />
        </picture>
        <div className="ed-hero-scrim" aria-hidden="true" />
      </div>

      <div className="ed-hero-inner">
        <div className="ed-hero-copy">
          <h1 className="ed-hero-title">
            {EDITORIAL_HERO.titlePrimary}{' '}
            <em>{EDITORIAL_HERO.titleEmphasis}</em>
          </h1>

          <p className="ed-hero-sub">{EDITORIAL_HERO.subtitle}</p>

          <div className="ed-hero-actions">
            <button
              type="button"
              className={`ed-btn-solid${isDarkHeroText ? ' is-white' : ''}`}
              onClick={onExploreCollection}
            >
              {EDITORIAL_HERO.primaryCta}
            </button>
            <button
              type="button"
              className="ed-hero-textlink"
              onClick={onOpenStudio}
            >
              {EDITORIAL_HERO.secondaryCta}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
