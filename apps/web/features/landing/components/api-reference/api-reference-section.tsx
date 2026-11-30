'use client';

import { ChevronDownIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

import { openApiSpec } from '../../api-reference/openapi';

import type { OpenApiSchema } from '@repo/shared-types/web/features/landing/api-reference/openapi';
import type {
  EndpointEntry,
  HttpMethod,
} from '@repo/shared-types/web/features/landing/components/api-reference/api-reference-section';

const methodStyles: Record<HttpMethod, string> = {
  get: 'bg-sky-soft text-sky-deep',
  post: 'bg-coral-soft text-coral-deep',
};

const resolveSchema = (schema: OpenApiSchema | undefined): OpenApiSchema | undefined => {
  if (!schema?.$ref) {
    return schema;
  }

  const name = schema.$ref.split('/').pop() ?? '';
  return openApiSpec.components.schemas[name];
};

const schemaTypeLabel = (schema: OpenApiSchema | undefined): string => {
  if (!schema) {
    return 'unknown';
  }

  if (schema.$ref) {
    return schema.$ref.split('/').pop() ?? 'object';
  }

  if (schema.enum) {
    return schema.enum.join(' | ');
  }

  if (schema.type === 'array') {
    return `${schemaTypeLabel(schema.items)}[]`;
  }

  return schema.format ? `${schema.type} (${schema.format})` : (schema.type ?? 'object');
};

const SchemaProperties = ({ schema, depth = 0 }: { schema?: OpenApiSchema; depth?: number }) => {
  const resolved = resolveSchema(schema);
  const target = resolved?.type === 'array' ? resolveSchema(resolved.items) : resolved;

  if (!target?.properties || depth > 1) {
    return null;
  }

  const required = new Set(target.required ?? []);

  return (
    <ul className={depth > 0 ? 'border-line mt-2 space-y-2 border-l-2 pl-4' : 'space-y-2'}>
      {Object.entries(target.properties).map(([name, property]) => (
        <li key={name}>
          <div className="flex flex-wrap items-baseline gap-x-2 font-mono text-[12px]">
            <span className="text-ink font-semibold">{name}</span>
            <span className="text-ink-faint">{schemaTypeLabel(property)}</span>
            {required.has(name) ? (
              <span className="text-coral-deep text-[10px] font-semibold tracking-wide uppercase">
                required
              </span>
            ) : null}
          </div>
          {property.description ? (
            <p className="text-ink-soft mt-0.5 text-xs leading-5">{property.description}</p>
          ) : null}
          {property.$ref !== undefined ||
          property.properties !== undefined ||
          property.items !== undefined ? (
            <SchemaProperties depth={depth + 1} schema={property} />
          ) : null}
        </li>
      ))}
    </ul>
  );
};

const EndpointDetails = ({ entry }: { entry: EndpointEntry }) => {
  const { operation } = entry;
  const requestSchema = operation.requestBody
    ? Object.values(operation.requestBody.content)[0]?.schema
    : undefined;

  return (
    <div className="border-line space-y-5 border-t border-dashed px-5 pt-4 pb-5 text-left">
      {operation.description ? (
        <p className="text-ink-soft text-sm leading-6">{operation.description}</p>
      ) : null}

      {entry.server ? (
        <p className="bg-cream-deep text-ink-faint w-fit rounded-full px-3 py-1 font-mono text-xs">
          Server: <span className="text-ink">{entry.server}</span>
        </p>
      ) : null}

      {operation.parameters?.length ? (
        <div>
          <h5 className="text-ink-faint text-xs font-semibold tracking-wide uppercase">
            Parameters
          </h5>
          <ul className="mt-3 space-y-2">
            {operation.parameters.map((parameter) => (
              <li key={`${parameter.in}-${parameter.name}`}>
                <div className="flex flex-wrap items-baseline gap-x-2 font-mono text-[12px]">
                  <span className="text-ink font-semibold">{parameter.name}</span>
                  <span className="text-ink-faint">
                    {parameter.in} · {schemaTypeLabel(parameter.schema)}
                  </span>
                  {parameter.required ? (
                    <span className="text-coral-deep text-[10px] font-semibold tracking-wide uppercase">
                      required
                    </span>
                  ) : null}
                </div>
                {parameter.description ? (
                  <p className="text-ink-soft mt-0.5 text-xs leading-5">{parameter.description}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {requestSchema ? (
        <div>
          <h5 className="text-ink-faint text-xs font-semibold tracking-wide uppercase">
            Request body
          </h5>
          <div className="mt-3">
            <SchemaProperties schema={requestSchema} />
          </div>
        </div>
      ) : null}

      <div>
        <h5 className="text-ink-faint text-xs font-semibold tracking-wide uppercase">Responses</h5>
        <ul className="mt-3 space-y-2">
          {Object.entries(operation.responses).map(([status, response]) => (
            <li className="flex gap-3 text-sm" key={status}>
              <span
                className={`mt-0.5 inline-flex h-6 shrink-0 items-center rounded-full px-2.5 font-mono text-[11px] font-semibold ${
                  status.startsWith('2') || status === '101'
                    ? 'bg-sage-soft text-sage-deep'
                    : 'bg-cream-deep text-ink-soft'
                }`}
              >
                {status}
              </span>
              <span className="text-ink-soft leading-6">{response.description}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

const EndpointRow = ({ entry }: { entry: EndpointEntry }) => {
  const [isOpen, setIsOpen] = useState(false);

  const handleToggle = (): void => {
    setIsOpen((open) => !open);
  };

  return (
    <article className="bg-paper shadow-soft ring-line overflow-hidden rounded-[20px] ring-1">
      <button
        aria-expanded={isOpen}
        className="hover:bg-cream focus-visible:bg-cream flex w-full items-center gap-3 px-5 py-4 text-left transition-colors focus-visible:outline-none"
        onClick={handleToggle}
        type="button"
      >
        <span
          className={`inline-flex w-[56px] shrink-0 items-center justify-center rounded-full py-1 text-[11px] font-semibold uppercase ${methodStyles[entry.method]}`}
        >
          {entry.method}
        </span>
        <span className="min-w-0 flex-1">
          <span className="text-ink block truncate font-mono text-[13px]">{entry.path}</span>
          <span className="text-ink-faint mt-0.5 block text-xs">{entry.operation.summary}</span>
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={`text-ink-faint size-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>
      {isOpen ? <EndpointDetails entry={entry} /> : null}
    </article>
  );
};

export const ApiReferenceSection = () => {
  const groups = useMemo(() => {
    const byTag = new Map<string, EndpointEntry[]>();

    for (const [path, pathItem] of Object.entries(openApiSpec.paths)) {
      const server = pathItem.servers?.[0];

      for (const method of ['get', 'post'] as const) {
        const operation = pathItem[method];

        if (!operation) {
          continue;
        }

        const tag = operation.tags[0] ?? 'Other';
        const entries = byTag.get(tag) ?? [];

        entries.push({
          id: `${method}-${path}`,
          method,
          path,
          server: server
            ? `${server.url}${server.description ? ` (${server.description})` : ''}`
            : undefined,
          operation,
        });
        byTag.set(tag, entries);
      }
    }

    return openApiSpec.tags
      .filter((tag) => byTag.has(tag.name))
      .map((tag) => {
        return { ...tag, entries: byTag.get(tag.name) ?? [] };
      });
  }, []);

  return (
    <div className="mt-24 scroll-mt-24" id="api-reference">
      <div className="mx-auto max-w-[720px] text-center">
        <p className="bg-sun-soft text-ink inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold">
          <span aria-hidden="true" className="bg-sun size-1.5 rounded-full" />
          OpenAPI {openApiSpec.openapi}
        </p>
        <h3 className="font-display text-ink mt-5 text-[34px] leading-[1.05] sm:text-[44px]">
          Developer API <em className="italic">reference</em>
        </h3>
        <p className="text-ink-soft mt-3 text-[15px] leading-6">
          Every endpoint exposed by the platform — authentication, planning, code generation,
          realtime streaming, and sandbox control — generated from the OpenAPI specification.
        </p>
      </div>

      <div className="mt-12 space-y-6">
        {groups.map((group) => (
          <section
            className="bg-cream-deep/60 ring-line-soft rounded-[28px] p-4 ring-1 sm:p-6"
            key={group.name}
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h4 className="font-display text-ink text-[26px] leading-none">{group.name}</h4>
              <p className="text-ink-faint max-w-[520px] text-xs leading-5">{group.description}</p>
            </div>
            <div className="mt-4 space-y-3">
              {group.entries.map((entry) => (
                <EndpointRow entry={entry} key={entry.id} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <a
          className="bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow inline-flex h-11 items-center justify-center rounded-full px-6 font-mono text-sm font-medium text-white transition-colors focus-visible:outline-none"
          href="/api/openapi"
          rel="noreferrer"
          target="_blank"
        >
          GET /api/openapi
        </a>
        <span className="text-ink-soft text-sm">Raw OpenAPI JSON for this reference.</span>
      </div>
    </div>
  );
};
