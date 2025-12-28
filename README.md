# deploy-validator

A TypeScript tool that validates deployment configurations before pushing to production. Prevents deployment failures by pre-checking config files, environment variables, and dependency versions.

## Installation

```bash
npm install
npm run build
```

For global CLI access:
```bash
npm link
```

## Usage

### Validate a config file against a JSON schema

```bash
deploy-validator validate -c config.yaml -s schema.json
```

Supports YAML, JSON, and TOML configuration files.

### Check environment variables

```bash
deploy-validator check-env -e .env -t .env.template
```

Compares your `.env` file against a template to find missing variables.

### Detect dependency conflicts

```bash
deploy-validator check-deps -f targets.json
```

Example `targets.json`:
```json
[
  { "name": "production", "configPath": "./prod.yaml", "dependencies": { "lodash": "^4.17.0" } },
  { "name": "staging", "configPath": "./staging.yaml", "dependencies": { "lodash": "^3.10.0" } }
]
```

### Full validation with config file

```bash
deploy-validator full -c deploy-validator.json
```

Example `deploy-validator.json`:
```json
{
  "schemas": [
    {
      "name": "app-config",
      "schemaPath": "./schemas/app.schema.json",
      "files": ["./config/prod.yaml", "./config/staging.yaml"]
    }
  ],
  "envCheck": {
    "envFile": ".env",
    "templateFile": ".env.template"
  },
  "targets": [
    { "name": "prod", "configPath": "./prod.yaml", "dependencies": { "express": "^4.18.0" } }
  ]
}
```

## Programmatic Usage

```typescript
import { DeployValidator } from 'deploy-validator';

const validator = new DeployValidator();

// Register and validate against a schema
validator.registerSchema('mySchema', { type: 'object', required: ['name'] });
const result = validator.validateConfig('./config.yaml', 'mySchema');

console.log(result.success, result.errors);
```

## License

MIT