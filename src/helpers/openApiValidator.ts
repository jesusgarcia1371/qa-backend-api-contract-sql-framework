import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import YAML from 'yaml';

const openApiPath = path.resolve(__dirname, '../../app/openapi.yaml');
const rawSpec = YAML.parse(fs.readFileSync(openApiPath, 'utf-8')) as {
  components?: { schemas?: Record<string, Record<string, unknown>> };
};

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const schemas = rawSpec.components?.schemas ?? {};
for (const [name, schema] of Object.entries(schemas)) {
  ajv.addSchema(schema, `#/components/schemas/${name}`);
}

/**
 * Validates any live HTTP JSON payload directly against the OpenAPI 3.0
 * component schema defined in app/openapi.yaml.
 */
export function assertMatchesOpenApiSchema(schemaName: string, payload: unknown): void {
  const ref = `#/components/schemas/${schemaName}`;
  const validate = ajv.getSchema(ref);
  if (!validate) {
    throw new Error(`OpenAPI schema "${schemaName}" not found in app/openapi.yaml`);
  }

  const valid = validate(payload);
  if (!valid) {
    const details = ajv.errorsText(validate.errors, { separator: '\n  - ' });
    throw new Error(
      `OpenAPI contract violation for "${schemaName}":\n  - ${details}\nPayload: ${JSON.stringify(payload)}`
    );
  }
}
