// Nav item type definition
export interface NavItem {
  label: string;
  href?: string;
  hasMenu?: boolean;
}

export interface FooterLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface FooterColumn {
  title: string;
  links: FooterLink[];
}

export interface ExamplePrompt {
  label: string;
  prompt: string;
}
