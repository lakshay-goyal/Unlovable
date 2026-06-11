'use client';

import { useMemo, useState } from 'react';

import { openApiSpec, type OpenApiOperation, type OpenApiSchema } from '../api-reference/openapi';

type HttpMethod = 'get' | 'post';

interface EndpointEntry {
  id: string;
  method: HttpMethod;
  path: string;
  server?: string;
  operation: OpenApiOperation;
}

const methodStyles: Record<HttpMethod, string> = {
  get: 'bg-blue-50 text-blue-700 border-blue-100',
  post: 'bg-orange-50 text-[#ff4b0a] border-orange-100',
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
    <ul className={depth > 0 ? 'mt-2 space-y-2 border-l border-[#e6e6e4] pl-4' : 'space-y-2'}>
      {Object.entries(target.properties).map(([name, property]) => (
        <li key={name}>
          <div className="flex flex-wrap items-baseline gap-x-2 font-mono text-[12px]">
            <span className="font-semibold text-[#2b2b2b]">{name}</span>
            <span className="text-[#9a9a98]">{schemaTypeLabel(property)}</span>
            {required.has(name) ? (
              <span className="text-[10px] font-semibold tracking-wide text-[#ff4b0a] uppercase">
                required
              </span>
            ) : null}
          </div>
          {property.description ? (
            <p className="mt-0.5 text-xs leading-5 text-[#6f6f6f]">{property.description}</p>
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
    <div className="space-y-5 border-t border-[#efefed] px-5 pt-4 pb-5 text-left">
      {operation.description ? (
        <p className="text-sm leading-6 text-[#6f6f6f]">{operation.description}</p>
      ) : null}

      {entry.server ? (
        <p className="font-mono text-xs text-[#9a9a98]">
          Server: <span className="text-[#2b2b2b]">{entry.server}</span>
        </p>
      ) : null}

      {operation.parameters?.length ? (
        <div>
          <h5 className="text-xs font-semibold tracking-wide text-[#9a9a98] uppercase">
            Parameters
          </h5>
          <ul className="mt-3 space-y-2">
            {operation.parameters.map((parameter) => (
              <li key={`${parameter.in}-${parameter.name}`}>
                <div className="flex flex-wrap items-baseline gap-x-2 font-mono text-[12px]">
                  <span className="font-semibold text-[#2b2b2b]">{parameter.name}</span>
                  <span className="text-[#9a9a98]">
                    {parameter.in} · {schemaTypeLabel(parameter.schema)}
                  </span>
                  {parameter.required ? (
                    <span className="text-[10px] font-semibold tracking-wide text-[#ff4b0a] uppercase">
                      required
                    </span>
                  ) : null}
                </div>
                {parameter.description ? (
                  <p className="mt-0.5 text-xs leading-5 text-[#6f6f6f]">{parameter.description}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {requestSchema ? (
        <div>
          <h5 className="text-xs font-semibold tracking-wide text-[#9a9a98] uppercase">
            Request body
          </h5>
          <div className="mt-3">
            <SchemaProperties schema={requestSchema} />
          </div>
        </div>
      ) : null}

      <div>
        <h5 className="text-xs font-semibold tracking-wide text-[#9a9a98] uppercase">Responses</h5>
        <ul className="mt-3 space-y-2">
          {Object.entries(operation.responses).map(([status, response]) => (
            <li className="flex gap-3 text-sm" key={status}>
              <span
                className={`mt-0.5 inline-flex h-6 shrink-0 items-center rounded-md px-2 font-mono text-[11px] font-semibold ${
                  status.startsWith('2') || status === '101'
                    ? 'bg-green-50 text-green-700'
                    : 'bg-[#f1f1ef] text-[#6f6f6f]'
                }`}
              >
                {status}
              </span>
              <span className="leading-6 text-[#6f6f6f]">{response.description}</span>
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
    <article className="overflow-hidden rounded-[14px] border border-[#e6e6e4] bg-white">
      <button
        aria-expanded={isOpen}
        className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-[#fafaf9]"
        onClick={handleToggle}
        type="button"
      >
        <span
          className={`inline-flex w-[52px] shrink-0 items-center justify-center rounded-md border py-1 text-[11px] font-semibold uppercase ${methodStyles[entry.method]}`}
        >
          {entry.method}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-[13px] text-[#2b2b2b]">{entry.path}</span>
          <span className="mt-0.5 block text-xs text-[#9a9a98]">{entry.operation.summary}</span>
        </span>
        <span
          aria-hidden
          className={`shrink-0 text-[#9a9a98] transition-transform ${isOpen ? 'rotate-180' : ''}`}
        >
          ▾
        </span>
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
    <div className="mt-16">
      <div className="mx-auto max-w-[760px] text-center">
        <p className="text-sm font-medium text-[#ff4b0a]">OpenAPI {openApiSpec.openapi}</p>
        <h3 className="mt-2 text-[28px] font-semibold text-[#2b2b2b] sm:text-[34px]">
          Developer API reference
        </h3>
        <p className="mt-3 text-[15px] leading-6 text-[#6f6f6f]">
          Every endpoint exposed by the platform — authentication, planning, code generation,
          realtime streaming, and sandbox control — generated from the OpenAPI specification.
        </p>
      </div>

      <div className="mt-10 space-y-10">
        {groups.map((group) => (
          <section key={group.name}>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h4 className="text-lg font-semibold text-[#2b2b2b]">{group.name}</h4>
              <p className="max-w-[520px] text-xs leading-5 text-[#9a9a98]">{group.description}</p>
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
          className="inline-flex h-11 items-center justify-center rounded-[10px] bg-[#ff4b0a] px-5 font-mono text-sm font-medium text-white transition-colors hover:bg-[#e64205]"
          href="/api/openapi"
          rel="noreferrer"
          target="_blank"
        >
          GET /api/openapi
        </a>
        <span className="text-sm text-[#6f6f6f]">Raw OpenAPI JSON for this reference.</span>
      </div>
    </div>
  );
};
