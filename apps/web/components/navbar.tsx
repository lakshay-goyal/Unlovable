"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  GalleryVerticalEndIcon,
  LogInIcon,
  LogOutIcon,
  UserPlusIcon,
} from "lucide-react"

import { authClient } from "@repo/auth/client"
import {
  useAuthStatus,
  useAuthStore,
  useAuthUser,
} from "@repo/state-management"
import { Button } from "@repo/ui-web/components/button"

const navbarButtonClassName =
  "bg-black text-white hover:bg-black hover:text-white dark:bg-black dark:text-white dark:hover:bg-black dark:hover:text-white"

export function Navbar() {
  const router = useRouter()
  const status = useAuthStatus()
  const user = useAuthUser()
  const clearAuthState = useAuthStore((state) => state.clearAuthState)

  async function onSignOut() {
    await authClient.signOut()
    clearAuthState()
    router.push("/login")
    router.refresh()
  }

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
          {status === "authenticated" ? (
            <>
              {user ? (
                <span className="hidden max-w-48 truncate text-sm text-muted-foreground sm:inline">
                  {user.name || user.email}
                </span>
              ) : null}
              <Button
                variant="ghost"
                type="button"
                className={navbarButtonClassName}
                onClick={onSignOut}
              >
                <LogOutIcon data-icon="inline-start" aria-hidden="true" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" className={navbarButtonClassName} asChild>
                <Link href="/login">
                  <LogInIcon data-icon="inline-start" aria-hidden="true" />
                  Login
                </Link>
              </Button>
              <Button className={navbarButtonClassName} asChild>
                <Link href="/signup">
                  <UserPlusIcon data-icon="inline-start" aria-hidden="true" />
                  Sign up
                </Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
