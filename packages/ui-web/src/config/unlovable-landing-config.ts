export const unlovableLandingConfig = {
  brand: {
    name: 'Unlovable',
  },
  colors: {
    page: '#f7f7f6',
    panel: '#ffffff',
    ink: '#2b2b2b',
    mutedInk: '#6f6f6f',
    softInk: '#a4a4a4',
    border: '#e6e6e4',
    faintBorder: '#eeeeec',
    orange: '#ff4b0a',
    orangeDark: '#e64205',
    chip: '#f1f1ef',
    shadow: '0 22px 55px rgba(36, 36, 36, 0.12)',
  },
  type: {
    fontFamily: 'inherit',
    heroDesktop: '61px',
    heroMobile: '42px',
  },
  layout: {
    maxWidth: '1110px',
    announcementWidth: '1088px',
    navbarHeight: '112px',
  },
  announcement: {
    text: 'Bring your ideas to life. and get early access to the Unlovable platform.',
    linkLabel: 'Try for free now ->',
    linkHref: '/signup',
  },
  navItems: [
    { label: 'Products', hasMenu: true },
    { label: 'Docs' },
    { label: 'Pricing' },
    { label: 'Blog' },
    { label: 'Resources', hasMenu: true },
  ],
  hero: {
    badge: 'Build and Break Ideas with AI',
    titleLineOne: 'Bring your',
    titleLineTwo: 'ideas to life',
    descriptionLineOne:
      'Describe what you want to build and watch it come to life.',
    descriptionLineTwo: 'with the web at scale.',
    descriptionHighlight: "It's also open source.",
    inputPlaceholder:
      'Ask Unlovable to create a landing page for your startup idea...',
  },
  techStacks: [
    { label: 'Next.js', value: 'nextjs' },
    { label: 'React.js', value: 'reactjs' },
    { label: 'React Native', value: 'react-native' },
  ],
  buildModes: ['Plan', 'Build'],
  browserPreview: {
    labelLeft: 'Logo',
    labelCenter: 'Navigation',
    labelRight: 'Button',
    jsonTitle: '[ .JSON ]',
  },
} as const;
