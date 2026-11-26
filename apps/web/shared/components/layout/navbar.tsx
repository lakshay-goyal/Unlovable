import { UnlovableNavbar } from '@repo/ui-web/components/unlovable-landing';

import { NavbarActions } from './navbar-actions';

export const Navbar = () => (
  <div className="border-line bg-cream border-b">
    <UnlovableNavbar actions={<NavbarActions />} />
  </div>
);
