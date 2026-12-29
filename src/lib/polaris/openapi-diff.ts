/**
 * Deterministic structural diff between two OpenAPI 3.x documents.
 * Catches removed paths/methods, newly required fields, and schema type changes
 * even if a human-authored changelog entry omitted `breaking: true`.
 */
export type OpenApiStructuralDiff = {
  breaking: boolean;
  reasons: string[];
  addedPaths: string[];
  removedPaths: string[];
  schemaChanges: string[];
};

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function schemaTypeKey(schema: unknown): string {
  if (!isRecord(schema)) return 'unknown';
  if (typeof schema.$ref === 'string') return schema.$ref;
  if (Array.isArray(schema.type)) return [...schema.type].sort().join('|');
  if (typeof schema.type === 'string') return schema.type;
  if (Array.isArray(schema.oneOf)) return `oneOf(${schema.oneOf.length})`;
  return 'unknown';
}

export function diffOpenApiSpecs(previousRaw: unknown, currentRaw: unknown): OpenApiStructuralDiff {
  const prevPaths = isRecord(previousRaw) && isRecord(previousRaw.paths) ? previousRaw.paths : {};
  const currPaths = isRecord(currentRaw) && isRecord(currentRaw.paths) ? currentRaw.paths : {};

  const reasons: string[] = [];
  const addedPaths: string[] = [];
  const removedPaths: string[] = [];
  const schemaChanges: string[] = [];

  for (const path of Object.keys(currPaths)) {
    if (!Object.prototype.hasOwnProperty.call(prevPaths, path)) {
      addedPaths.push(path);
    }
  }

  for (const path of Object.keys(prevPaths)) {
    const prevOpMap = prevPaths[path];
    const currOpMap = currPaths[path];
    if (!isRecord(currOpMap)) {
      removedPaths.push(path);
      reasons.push(`Removed path ${path}`);
      continue;
    }
    if (!isRecord(prevOpMap)) continue;
    for (const method of HTTP_METHODS) {
      if (isRecord(prevOpMap[method]) && !isRecord(currOpMap[method])) {
        const label = `${method.toUpperCase()} ${path}`;
        removedPaths.push(label);
        reasons.push(`Removed endpoint ${label}`);
      }
    }
  }

  const prevSchemas =
    isRecord(previousRaw) && isRecord(previousRaw.components) && isRecord(previousRaw.components.schemas)
      ? previousRaw.components.schemas
      : {};
  const currSchemas =
    isRecord(currentRaw) && isRecord(currentRaw.components) && isRecord(currentRaw.components.schemas)
      ? currentRaw.components.schemas
      : {};

  for (const [name, prevSchema] of Object.entries(prevSchemas)) {
    const currSchema = currSchemas[name];
    if (!isRecord(currSchema)) {
      schemaChanges.push(`Removed schema ${name}`);
      reasons.push(`Removed schema ${name}`);
      continue;
    }
    if (!isRecord(prevSchema)) continue;

    const prevReq = new Set(asStringArray(prevSchema.required));
    const currReq = asStringArray(currSchema.required);
    for (const field of currReq) {
      if (!prevReq.has(field)) {
        schemaChanges.push(`${name}.${field} became required`);
        reasons.push(`Schema ${name}.${field} became required`);
      }
    }

    const prevProps = isRecord(prevSchema.properties) ? prevSchema.properties : {};
    const currProps = isRecord(currSchema.properties) ? currSchema.properties : {};
    for (const [prop, prevDef] of Object.entries(prevProps)) {
      const currDef = currProps[prop];
      if (!isRecord(currDef)) {
        schemaChanges.push(`Removed ${name}.${prop}`);
        reasons.push(`Removed schema property ${name}.${prop}`);
        continue;
      }
      const prevType = schemaTypeKey(prevDef);
      const currType = schemaTypeKey(currDef);
      if (prevType !== 'unknown' && currType !== 'unknown' && prevType !== currType) {
        schemaChanges.push(`Changed ${name}.${prop} type ${prevType} -> ${currType}`);
        reasons.push(`Changed ${name}.${prop} type from ${prevType} to ${currType}`);
      }
    }
  }

  return {
    breaking: reasons.length > 0,
    reasons,
    addedPaths,
    removedPaths,
    schemaChanges,
  };
}
