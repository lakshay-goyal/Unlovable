import { UnlovableNavbar } from '@repo/ui-web/components/unlovable-landing';

import { NavbarActions } from './navbar-actions';

export function Navbar() {
  return (
    <div className="border-b border-[#e6e6e4] bg-[#f7f7f6]">
      <UnlovableNavbar actions={<NavbarActions />} />
    </div>
  );
}
