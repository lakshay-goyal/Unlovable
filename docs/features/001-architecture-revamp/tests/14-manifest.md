# Spec 14 test manifest — security, limits and readiness

Worktree `001-architecture-revamp-14`, base `347f6ea` (fast-forwarded from
`de6286e` onto spec 00). Execute (2026-11-28): 23 green, TP15 built but not run
(Docker down). At tdd time all rows were red: every file fails to load on a
missing export or a missing module the spec contracts. `bun test` result: 0
pass, 8 fail across 8 files.

TP01 · R1 · packages/service-integrations/src/env/required-secrets.test.ts::TP01
production backend lists the missing, default-valued and too-short secrets by
name only (+ TP01 a 32-character token secret is accepted) · green ·
MissingRequiredSecretsError export not found TP02 · R1 ·
packages/service-integrations/src/env/required-secrets.test.ts::TP02 production
codegeneration with every variable set and short API keys boots · green ·
findProblemSecretNames export missing TP03 · R2 ·
packages/service-integrations/src/env/required-secrets.test.ts::TP03 an unknown
service name throws in development and names the service · green ·
UnknownServiceNameError export not found TP04 · R3 ·
packages/service-integrations/src/env/required-secrets.test.ts::TP04 development
with no secrets returns and warns once with the missing names · green · stub
ignores environment, warn TP05 · R4 ·
packages/service-integrations/src/plans/stream-token-secrets.test.ts::TP05
production codegen getter falls back to the plan secret and never to the public
default (+ plan getter case) · green · MissingRequiredSecretsError export not
found TP06 · R5 ·
packages/service-integrations/src/plans/stream-token-secrets.test.ts::TP06
development getters keep the fallback order read from the injected environment ·
green · getters lack environment parameter TP07 · R6 ·
apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts::TP07
six turns.create requests in one window are allowed and the seventh is blocked ·
green · limiter module does not exist TP08 · R6 ·
apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts::TP08
moving into the next window resets the count · green · limiter module does not
exist TP09 · R7 ·
apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts::TP09
retryAfterSeconds is 1 at the last second of the window and 50 at 10 seconds in
· green · limiter module does not exist TP10 · R8 ·
apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts::TP10
a failing counter skips the limit instead of blocking · green · limiter module
does not exist TP11 · R7 ·
apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts::TP11
over the limit, next receives a TooManyRequestsError with the limiter retry time
· green · middleware factory and limiter missing TP12 · R6 ·
apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts::TP12
signed-in requests count per user, anonymous and session-error requests count
per IP · green · middleware factory and limiter missing TP13 · R8 ·
apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts::TP13
with a failing counter the request passes with no error · green · middleware
factory and limiter missing TP14 · R9 ·
apps/backend/src/modules/limits/services/user-generation-quota.service.test.ts::TP14
a user one below the maximum may start another generation (+ at the maximum gets
a 429) · green · createUserGenerationQuotaChecker export missing TP15 · R9 ·
apps/backend/src/modules/limits/repositories/active-generations.repository.integration.test.ts::TP15
a running turn plus a queued legacy generation without a turn count as 2 · not
run (Postgres down) · repository module does not exist TP16 · R10 ·
apps/backend/src/modules/health/services/readiness.service.test.ts::TP16 a
database check that never resolves is reported down after the timeout · green ·
readiness module does not exist TP17 · R10 ·
apps/backend/src/modules/health/controllers/health.controller.test.ts::TP17 both
dependencies down answers 503 naming both (+ one down, both ok) · green ·
createReadinessController export missing TP18 · R11 ·
apps/backend/src/modules/health/controllers/health.controller.test.ts::TP18
liveness answers 200 ok and is a plain handler with no readiness checker · green
· file fails on missing export TP19 · R4 ·
packages/service-integrations/src/plans/stream-token-secrets.test.ts::TP19
production getters treat blank secrets as missing and throw · green ·
MissingRequiredSecretsError export not found TP20 · R4 ·
packages/service-integrations/src/plans/stream-token-secrets.test.ts::TP20
production getters refuse a variable whose value is the public development
default · green · MissingRequiredSecretsError export not found TP21 · R8 ·
apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts::TP21
a counter reply that is not a finite number skips the limit · green · limiter
module does not exist TP22 · R6 ·
apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts::TP22
an anonymous request without an IP is counted under ip:unknown · green ·
middleware factory and limiter missing TP23 · R9 ·
apps/backend/src/modules/limits/services/user-generation-quota.service.test.ts::TP23
a failing repository becomes a ServiceUnavailableError with the spec message ·
green · createUserGenerationQuotaChecker export missing TP24 · R10 ·
apps/backend/src/modules/health/services/readiness.service.test.ts::TP24 a ping
that rejects immediately or throws synchronously is reported down without
rejecting · green · readiness module does not exist
