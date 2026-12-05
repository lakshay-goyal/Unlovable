/**
 * Build-failure classification. A preview failure can be a fixable code error
 * (compile/type/import) or an unfixable infra/resource problem (OOM, SIGKILL, lost
 * sandbox). The preview repair scheduler uses this to decide whether to ask
 * codegen for a repair turn.
 */

/**
 * True when a build failure is an infra/resource problem (OOM, SIGKILL, lost
 * sandbox), not a code error — re-prompting codegen cannot fix these.
 */
export function isUnfixableBuildError(message: string): boolean {
  return (
    /signal:\s*killed|SIGKILL|Forced quit|out of memory|heap out of memory|JavaScript heap|Sandbox\s+\S+\s+not found/i.test(
      message
    ) ||
    // The shell's OOM-kill report: "Killed" on its own line or after the pid
    // ("sh: line 1:  123 Killed  vite build"). Case-sensitive, so app text such as a
    // `killed` variable in a compile error is still a fixable code error.
    /(^|\d\s+)Killed\b/m.test(message)
  );
}
