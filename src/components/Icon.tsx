import type { SVGProps } from 'react'

export type IconName =
  | 'flower'
  | 'wrap'
  | 'vase'
  | 'sparkle'
  | 'search'
  | 'undo'
  | 'redo'
  | 'shuffle'
  | 'trash'
  | 'plus'
  | 'minus'
  | 'copy'
  | 'rotate'
  | 'rotateLeft'
  | 'rotateRight'
  | 'reset'
  | 'share'
  | 'download'
  | 'close'
  | 'check'
  | 'leaf'
  | 'arrow'
  | 'move'
  | 'presets'
  | 'bag'
  | 'ribbon'
  | 'user'
  | 'logout'
  | 'calendar'
  | 'mail'
  | 'filter'
  | 'shield'
  | 'menu'
  | 'chevronDown'

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName
  size?: number
}

export function Icon({ name, size = 18, className, ...rest }: IconProps) {
  const props: SVGProps<SVGSVGElement> = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    className,
    ...rest,
  }

  switch (name) {
    case 'flower':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="2.6" />
          <path d="M12 4.2c1.8 0 3 1.4 2.6 3.1-.3 1.2-1.4 2.1-2.6 2.1s-2.3-.9-2.6-2.1C9 5.6 10.2 4.2 12 4.2Z" />
          <path d="M12 19.8c-1.8 0-3-1.4-2.6-3.1.3-1.2 1.4-2.1 2.6-2.1s2.3.9 2.6 2.1c.4 1.7-.8 3.1-2.6 3.1Z" />
          <path d="M4.2 12c0-1.8 1.4-3 3.1-2.6 1.2.3 2.1 1.4 2.1 2.6s-.9 2.3-2.1 2.6c-1.7.4-3.1-.8-3.1-2.6Z" />
          <path d="M19.8 12c0 1.8-1.4 3-3.1 2.6-1.2-.3-2.1-1.4-2.1-2.6s.9-2.3 2.1-2.6c1.7-.4 3.1.8 3.1 2.6Z" />
        </svg>
      )
    case 'wrap':
      return (
        <svg {...props}>
          <path d="M5 7.5 12 4l7 3.5-4.5 12.5h-5L5 7.5Z" />
          <path d="M8.5 13.5h7" />
          <path d="M12 4v6" />
        </svg>
      )
    case 'vase':
      return (
        <svg {...props}>
          <path d="M9 4h6" />
          <path d="M10 4v3.2c0 .9-.6 1.7-1.4 2.3C7 10.7 6.5 12.5 6.8 14.5c.3 2.1 1.3 4 2.7 5.5h5c1.4-1.5 2.4-3.4 2.7-5.5.3-2-.2-3.8-1.8-5-.8-.6-1.4-1.4-1.4-2.3V4" />
        </svg>
      )
    case 'sparkle':
      return (
        <svg {...props}>
          <path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5 10.1 12.8 4.5 10.9 10.1 9 12 3.5Z" />
          <path d="M18.5 4v3" />
          <path d="M17 5.5h3" />
          <path d="M5.5 17v2.5" />
          <path d="M4.25 18.25h2.5" />
        </svg>
      )
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
      )
    case 'undo':
      return (
        <svg {...props}>
          <path d="M9 7 4 12l5 5" />
          <path d="M4 12h10.5a5.5 5.5 0 0 1 0 11H12" />
        </svg>
      )
    case 'redo':
      return (
        <svg {...props}>
          <path d="m15 7 5 5-5 5" />
          <path d="M20 12H9.5a5.5 5.5 0 0 0 0 11H12" />
        </svg>
      )
    case 'shuffle':
      return (
        <svg {...props}>
          <path d="M16 4h4v4" />
          <path d="M4 19 20 4" />
          <path d="M16 20h4v-4" />
          <path d="m14.5 14.5 5.5 5.5" />
          <path d="m4 5 5.5 5.5" />
        </svg>
      )
    case 'trash':
      return (
        <svg {...props}>
          <path d="M4.5 7h15" />
          <path d="M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" />
          <path d="M6.5 7 7.4 19a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
          <path d="M10 11v5.5" />
          <path d="M14 11v5.5" />
        </svg>
      )
    case 'plus':
      return (
        <svg {...props}>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      )
    case 'minus':
      return (
        <svg {...props}>
          <path d="M5 12h14" />
        </svg>
      )
    case 'copy':
      return (
        <svg {...props}>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" />
        </svg>
      )
    case 'rotate':
    case 'rotateRight':
      return (
        <svg {...props}>
          <path d="M20 12a8 8 0 1 1-2.3-5.6" />
          <path d="M20 4v5h-5" />
        </svg>
      )
    case 'rotateLeft':
      return (
        <svg {...props}>
          <path d="M4 12a8 8 0 1 0 2.3-5.6" />
          <path d="M4 4v5h5" />
        </svg>
      )
    case 'reset':
      return (
        <svg {...props}>
          <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
          <path d="M3.5 4.5v4.5H8" />
          <circle cx="12" cy="12" r="1.75" />
        </svg>
      )
    case 'share':
      return (
        <svg {...props}>
          <circle cx="18" cy="5.5" r="2.5" />
          <circle cx="6" cy="12" r="2.5" />
          <circle cx="18" cy="18.5" r="2.5" />
          <path d="m8.2 10.8 7.6-4.1" />
          <path d="m8.2 13.2 7.6 4.1" />
        </svg>
      )
    case 'download':
      return (
        <svg {...props}>
          <path d="M12 4v11" />
          <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
          <path d="M4.5 19.5h15" />
        </svg>
      )
    case 'close':
      return (
        <svg {...props}>
          <path d="M6 6l12 12" />
          <path d="M18 6 6 18" />
        </svg>
      )
    case 'check':
      return (
        <svg {...props}>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      )
    case 'leaf':
      return (
        <svg {...props}>
          <path d="M19 5c-7 0-12.5 3.8-13.5 11.5 7.7-1 11.5-6.5 11.5-11.5" />
          <path d="M5.5 16.5C8 14 11 11.5 15 9" />
          <path d="M4 20c.8-1.5 1.5-2.6 1.5-3.5" />
        </svg>
      )
    case 'arrow':
      return (
        <svg {...props}>
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </svg>
      )
    case 'move':
      return (
        <svg {...props}>
          <path d="M12 3v18" />
          <path d="M3 12h18" />
          <path d="m9 6 3-3 3 3" />
          <path d="m9 18 3 3 3-3" />
          <path d="m6 9-3 3 3 3" />
          <path d="m18 9 3 3-3 3" />
        </svg>
      )
    case 'presets':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
        </svg>
      )
    case 'bag':
      return (
        <svg {...props}>
          <path d="M6 8h12l1 12H5L6 8Z" />
          <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
        </svg>
      )
    case 'ribbon':
      return (
        <svg {...props}>
          <path d="M12 10c-2.2-3.4-6.2-4.8-7.5-2.6-1.2 2 1.7 4.4 7.5 3.6 5.8.8 8.7-1.6 7.5-3.6C18.2 5.2 14.2 6.6 12 10Z" />
          <path d="M10.5 11.2 7.5 20l3.2-2.2L12 20" />
          <path d="M13.5 11.2 16.5 20l-3.2-2.2L12 20" />
        </svg>
      )
    case 'user':
      return (
        <svg {...props}>
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5 19.5c1.5-3.2 4-4.5 7-4.5s5.5 1.3 7 4.5" />
        </svg>
      )
    case 'logout':
      return (
        <svg {...props}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="M16 17l5-5-5-5" />
          <path d="M21 12H9" />
        </svg>
      )
    case 'calendar':
      return (
        <svg {...props}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M3.5 9.5h17" />
          <path d="M8 3v3.5M16 3v3.5" />
        </svg>
      )
    case 'mail':
      return (
        <svg {...props}>
          <rect x="3" y="5.5" width="18" height="13" rx="2" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      )
    case 'filter':
      return (
        <svg {...props}>
          <path d="M4 6h16l-6 7v5l-4 2v-7L4 6Z" />
        </svg>
      )
    case 'shield':
      return (
        <svg {...props}>
          <path d="M12 3.5 19 6.5v5.5c0 4.2-3 7.4-7 8.5-4-1.1-7-4.3-7-8.5V6.5l7-3Z" />
        </svg>
      )
    case 'menu':
      return (
        <svg {...props}>
          <path d="M4 7h16" />
          <path d="M4 12h16" />
          <path d="M4 17h16" />
        </svg>
      )
    case 'chevronDown':
      return (
        <svg {...props}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      )
  }
}
