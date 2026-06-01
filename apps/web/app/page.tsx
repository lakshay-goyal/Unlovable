import { UnlovableLandingPage } from "@repo/ui-web/components/unlovable-landing";

import { NavbarActions } from "../components/navbar-actions";

export default async function Page() {
  return <UnlovableLandingPage actions={<NavbarActions />} />;
}
