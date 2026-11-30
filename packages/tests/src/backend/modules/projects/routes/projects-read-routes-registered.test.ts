// Review 10 F6(a): the production projectsRouter mounts every spec 10 read route with its
// validators. Read from the router itself, so a dropped `projectsRouter.get(...)` line fails here
// (the TP21/TP28 controller tests build their own Router). Spec 11/12 routes are covered by
// projects.routes.test.ts and are not repeated here.
// Review 10 F6(a): the production projectsRouter mounts every spec 10 read route with its
// validators. Read from the router itself, so a dropped `projectsRouter.get(...)` line fails here
// (the TP21/TP28 controller tests build their own Router). Spec 11/12 routes are covered by
// projects.routes.test.ts and are not repeated here.
// Review 10 F6(a): the production projectsRouter mounts every spec 10 read route with its
// validators. Read from the router itself, so a dropped `projectsRouter.get(...)` line fails here
// (the TP21/TP28 controller tests build their own Router). Spec 11/12 routes are covered by
// projects.routes.test.ts and are not repeated here.
// Review 10 F6(a): the production projectsRouter mounts every spec 10 read route with its
// validators. Read from the router itself, so a dropped `projectsRouter.get(...)` line fails here
// (the TP21/TP28 controller tests build their own Router). Spec 11/12 routes are covered by
// projects.routes.test.ts and are not repeated here.
import { projectsRouter } from 'backend/src/modules/projects/routes/projects.routes.ts';
import { describe, expect, test } from 'bun:test';

type RouteLayer = {
  route?: { path: string; methods: Record<string, boolean>; stack: unknown[] };
};

const spec10ReadRoutes: Array<{ path: string; minimumHandlers: number }> = [
  { path: '/api/projects', minimumHandlers: 1 },
  { path: '/api/projects/:projectId', minimumHandlers: 2 },
  { path: '/api/projects/:projectId/turns', minimumHandlers: 3 },
  { path: '/api/projects/:projectId/revisions', minimumHandlers: 3 },
  { path: '/api/projects/:projectId/revisions/:revisionId', minimumHandlers: 2 },
  { path: '/api/projects/:projectId/revisions/:revisionId/diff', minimumHandlers: 2 },
  { path: '/api/projects/:projectId/events', minimumHandlers: 3 },
];

function findGetRoute(path: string) {
  const layers = (projectsRouter as unknown as { stack: RouteLayer[] }).stack;
  return layers.find((layer) => layer.route?.path === path && layer.route.methods.get === true)
    ?.route;
}

describe('projects router spec 10 read routes', () => {
  for (const { path, minimumHandlers } of spec10ReadRoutes) {
    test(`GET ${path} is registered with its validators and handler`, () => {
      const route = findGetRoute(path);

      expect(route).toBeDefined();
      expect(route!.stack.length).toBeGreaterThanOrEqual(minimumHandlers);
    });
  }
});
