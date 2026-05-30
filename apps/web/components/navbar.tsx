import Link from "next/link"
import { GalleryVerticalEndIcon, LogInIcon, UserPlusIcon } from "lucide-react"

import { Button } from "@repo/ui-web/components/button"

export function Navbar() {
  return (
    <header className="w-full border-b bg-background">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-medium">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <GalleryVerticalEndIcon className="size-4" aria-hidden="true" />
          </span>
          <span>Acme Inc.</span>
        </Link>

        <nav className="flex items-center gap-2" aria-label="Primary">
          <Button variant="ghost" asChild>
            <Link href="/login">
              <LogInIcon data-icon="inline-start" aria-hidden="true" />
              Login
            </Link>
          </Button>
          <Button asChild>
            <Link href="/signup">
              <UserPlusIcon data-icon="inline-start" aria-hidden="true" />
              Sign up
            </Link>
          </Button>
        </nav>
      </div>
    </header>
  )
}
