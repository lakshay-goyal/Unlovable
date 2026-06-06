import { Template } from "e2b";

function createBaseTemplate(starterPath: string, installCommand: string) {
  return Template({ fileContextPath: "." })
    .fromBunImage("1.3")
    .setWorkdir("/home/user/app")
    .copy(starterPath, "/home/user/app")
    .runCmd(installCommand)
    .runCmd("bun pm cache rm || true");
}

export const viteTemplate = createBaseTemplate("starters/vite", "bun install");
export const nextTemplate = createBaseTemplate("starters/next", "bun install");

export const templates = [
  {
    name: "vite",
    devAlias: "unlovable-vite-dev",
    prodAlias: "unlovable-vite",
    template: viteTemplate,
  },
  {
    name: "next",
    devAlias: "unlovable-next-dev",
    prodAlias: "unlovable-next",
    template: nextTemplate,
  },
] as const;
