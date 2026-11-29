/**
 * Plan worker exports. Importing this module starts nothing; the service entrypoint calls
 * `startPlanJobConsumer()`.
 */
export { startPlanJobConsumer, stopPlanJobConsumer } from './plan-job-consumer';
